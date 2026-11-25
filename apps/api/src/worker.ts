import { randomUUID } from 'node:crypto';
import { Worker } from 'bullmq';
import { env } from './config/env.js';
import { pool } from './db/pool.js';
import { EMAIL_QUEUE_NAME, emailQueue, type EmailJobData } from './queue/email.queue.js';
import { reconcileScheduledEmails } from './queue/reconcile.js';
import { redis } from './queue/connection.js';
import { claimHourlySend, shouldNotifyRateLimit } from './queue/rate-limit.js';
import { sendEmail } from './services/smtp.service.js';
import { indexEmail } from './services/search.service.js';
import { notifyRateLimit } from './services/slack.service.js';
import type { ResultSetHeader, RowDataPacket } from 'mysql2';

type EmailRecord = RowDataPacket & {
  id: string;
  recipient_email: string;
  subject: string;
  body: string;
  sender_id: string;
  hourly_limit: number;
  batch_hourly_limit: number;
  from_email: string;
  from_name: string;
  user_id: string;
  scheduled_at: Date;
  sequence_number: number;
  attempt_count: number;
  status: 'scheduled' | 'processing' | 'sent' | 'failed';
};

const worker = new Worker<EmailJobData>(
  EMAIL_QUEUE_NAME,
  async (job) => {
    const [records] = await pool.query<EmailRecord[]>(
      `SELECT e.*, s.hourly_limit, s.from_email, s.from_name, b.user_id, b.hourly_limit AS batch_hourly_limit
    FROM emails e JOIN senders s ON s.id=e.sender_id JOIN email_batches b ON b.id=e.batch_id WHERE e.id=?`,
      [job.data.emailId],
    );
    const email = records[0];
    if (!email) return;
    if (email.status === 'sent' || email.status === 'failed') return;

    // Conditional state transition is the idempotency gate: only one worker may own a scheduled email.
    const [claim] = await pool.query<ResultSetHeader>(
      "UPDATE emails SET status='processing', attempt_count=attempt_count+1 WHERE id=? AND status='scheduled'",
      [email.id],
    );
    if (claim.affectedRows !== 1) return;

    const hourlyLimit = email.batch_hourly_limit || email.hourly_limit || env.MAX_EMAILS_PER_HOUR_PER_SENDER;
    const rate = await claimHourlySend(email.sender_id, hourlyLimit);
    if (!rate.allowed) {
      const deferIndex = Number(
        await redis.incr(`email-defer:${email.sender_id}:${rate.nextWindowAt.toISOString().slice(0, 13)}`),
      );
      const nextAt = new Date(rate.nextWindowAt.getTime() + deferIndex * env.MIN_SEND_INTERVAL_MS);
      await pool.query(
        "UPDATE emails SET status='scheduled', scheduled_at=? WHERE id=? AND status='processing'",
        [nextAt, email.id],
      );
      await pool.query(
        "INSERT INTO email_attempts (id, email_id, attempt_number, outcome, completed_at, error_message) VALUES (?, ?, ?, 'deferred', NOW(3), ?)",
        [
          randomUUID(),
          email.id,
          email.attempt_count + 1,
          `Hourly sender limit reached; deferred to ${nextAt.toISOString()}`,
        ],
      );
      if (await shouldNotifyRateLimit(email.sender_id, rate.retryAfterMs))
        await notifyRateLimit(email.user_id, email.from_email, hourlyLimit).catch((error) =>
          console.error('Slack rate-limit notification failed', error),
        );
      await indexEmail({
        id: email.id,
        userId: email.user_id,
        recipientEmail: email.recipient_email,
        subject: email.subject,
        status: 'scheduled',
        scheduledAt: nextAt.toISOString(),
      }).catch((error) => console.error('Elasticsearch indexing failed', error));
      const deferredJobId = `email-${email.id}-defer-${Date.now()}`;
      await pool.query('UPDATE emails SET bullmq_job_id=? WHERE id=?', [deferredJobId, email.id]);
      await emailQueue.add(
        'deliver-email',
        { emailId: email.id },
        {
          jobId: deferredJobId,
          delay: Math.max(0, nextAt.getTime() - Date.now()),
          attempts: 3,
          backoff: { type: 'exponential', delay: 5000 },
        },
      );
      return;
    }
    const attemptId = randomUUID();
    const attemptNumber = email.attempt_count + 1;
    await pool.query(
      "INSERT INTO email_attempts (id, email_id, attempt_number, outcome) VALUES (?, ?, ?, 'processing')",
      [attemptId, email.id, attemptNumber],
    );
    try {
      const sent = await sendEmail({
        fromEmail: email.from_email,
        fromName: email.from_name,
        to: email.recipient_email,
        subject: email.subject,
        body: email.body,
      });
      await pool.query("UPDATE emails SET status='sent', sent_at=NOW(3), provider_message_id=? WHERE id=?", [
        sent.messageId,
        email.id,
      ]);
      await pool.query(
        "UPDATE email_attempts SET outcome='sent', completed_at=NOW(3), smtp_message_id=? WHERE id=?",
        [sent.messageId, attemptId],
      );
      await indexEmail({
        id: email.id,
        userId: email.user_id,
        recipientEmail: email.recipient_email,
        subject: email.subject,
        status: 'sent',
        scheduledAt: new Date(email.scheduled_at).toISOString(),
        sentAt: new Date().toISOString(),
      }).catch((error) => console.error('Elasticsearch indexing failed', error));
      console.log(
        `Sent ${email.id} to ${email.recipient_email}${sent.previewUrl ? ` | Ethereal preview: ${sent.previewUrl}` : ''}`,
      );
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Unknown SMTP error';
      await pool.query(
        "UPDATE emails SET status=IF(attempt_count >= 3, 'failed', 'scheduled'), last_error=? WHERE id=?",
        [message, email.id],
      );
      await pool.query(
        "UPDATE email_attempts SET outcome='failed', completed_at=NOW(3), error_message=? WHERE id=?",
        [message, attemptId],
      );
      throw error;
    }
  },
  {
    connection: redis,
    concurrency: env.WORKER_CONCURRENCY,
    limiter: env.MIN_SEND_INTERVAL_MS > 0 ? { max: 1, duration: env.MIN_SEND_INTERVAL_MS } : undefined,
  },
);

worker.on('completed', (job) => console.log(`Completed ${job.id}`));
worker.on('failed', (job, error) => console.error(`Failed ${job?.id}:`, error.message));
process.on('SIGTERM', async () => {
  await worker.close();
  await pool.end();
  await redis.quit();
});
reconcileScheduledEmails()
  .then((restored) =>
    console.log(
      `Email worker started with concurrency=${env.WORKER_CONCURRENCY}, minimum send interval=${env.MIN_SEND_INTERVAL_MS}ms, reconciled=${restored}`,
    ),
  )
  .catch((error) => {
    console.error('Startup reconciliation failed', error);
    process.exit(1);
  });
