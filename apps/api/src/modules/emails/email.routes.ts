import { randomUUID } from 'node:crypto';
import { Router } from 'express';
import multer from 'multer';
import { z } from 'zod';
import { pool } from '../../db/pool.js';
import { requireAuth } from '../../middleware/require-auth.js';
import { emailQueue, enqueueEmail } from '../../queue/email.queue.js';
import { env } from '../../config/env.js';
import { indexEmail, removeEmailFromIndex, type SearchEmailDocument } from '../../services/search.service.js';
import type { RowDataPacket } from 'mysql2';

const upload = multer({ storage: multer.memoryStorage(), limits: { fileSize: 2 * 1024 * 1024 } });
const router = Router();
const emailPattern = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

function parseRecipients(file?: Express.Multer.File): string[] {
  if (!file) throw new Error('A CSV or text file of recipient emails is required');
  const values = file.buffer
    .toString('utf8')
    .split(/[\s,;|]+/)
    .map((value) => value.trim().replace(/^"|"$/g, '').toLowerCase());
  const unique = [...new Set(values.filter((value) => emailPattern.test(value)))];
  if (!unique.length) throw new Error('No valid email addresses were found in the uploaded file');
  return unique;
}

router.post('/batches', requireAuth, upload.single('file'), async (req, res, next) => {
  try {
    const data = z
      .object({
        subject: z.string().min(1).max(998),
        body: z.string().min(1),
        startAt: z.string().datetime(),
        delayBetweenMs: z.coerce.number().int().min(0),
        hourlyLimit: z.coerce.number().int().min(1).max(100_000),
        senderId: z.string().uuid().optional(),
      })
      .parse(req.body);
    const recipients = parseRecipients(req.file);
    const startAt = new Date(data.startAt);
    if (startAt.getTime() < Date.now() - 5_000)
      return res.status(400).json({ message: 'Start time must be in the future' });
    const connection = await pool.getConnection();
    const batchId = randomUUID();
    const emails: Array<{ id: string; scheduledAt: Date; recipientEmail: string }> = [];
    try {
      await connection.beginTransaction();
      const [senderRows] = await connection.query<(RowDataPacket & { id: string })[]>(
        'SELECT id FROM senders WHERE id = COALESCE(?, id) AND user_id = ? AND is_active = TRUE LIMIT 1',
        [data.senderId ?? null, req.session.userId],
      );
      const sender = senderRows[0];
      if (!sender) throw new Error('No active sender is configured for this account');
      await connection.query(
        'INSERT INTO email_batches (id, user_id, sender_id, subject, body, requested_start_at, delay_between_ms, hourly_limit, total_recipients) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)',
        [
          batchId,
          req.session.userId,
          sender.id,
          data.subject,
          data.body,
          startAt,
          data.delayBetweenMs,
          data.hourlyLimit,
          recipients.length,
        ],
      );
      for (const [sequence, recipient] of recipients.entries()) {
        const id = randomUUID();
        const scheduledAt = new Date(startAt.getTime() + sequence * data.delayBetweenMs);
        await connection.query(
          'INSERT INTO emails (id, batch_id, sender_id, recipient_email, subject, body, scheduled_at, bullmq_job_id, sequence_number) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)',
          [id, batchId, sender.id, recipient, data.subject, data.body, scheduledAt, `email-${id}`, sequence],
        );
        emails.push({ id, scheduledAt, recipientEmail: recipient });
      }
      await connection.commit();
    } catch (error) {
      await connection.rollback();
      throw error;
    } finally {
      connection.release();
    }
    await Promise.all(emails.map((email) => enqueueEmail(email.id, email.scheduledAt)));
    // The search index is a projection: enqueueing remains successful if Elasticsearch is temporarily unavailable.
    await Promise.all(
      emails.map((email) =>
        indexEmail({
          id: email.id,
          userId: req.session.userId!,
          recipientEmail: email.recipientEmail,
          subject: data.subject,
          status: 'scheduled',
          scheduledAt: email.scheduledAt.toISOString(),
        } satisfies SearchEmailDocument).catch((error) =>
          console.error('Elasticsearch indexing failed', error),
        ),
      ),
    );
    res.status(201).json({ batchId, scheduled: emails.length });
  } catch (error) {
    next(error);
  }
});

router.get('/', requireAuth, async (req, res, next) => {
  try {
    const status = z.enum(['scheduled', 'sent', 'failed']).optional().parse(req.query.status);
    const page = Math.max(1, Number(req.query.page ?? 1));
    const pageSize = Math.min(100, Math.max(1, Number(req.query.pageSize ?? 25)));
    const statuses = status ? [status] : ['scheduled', 'processing', 'sent', 'failed'];
    const [rows] = await pool.query(
      `SELECT e.id, e.recipient_email AS recipientEmail, e.subject, e.scheduled_at AS scheduledAt, e.sent_at AS sentAt, e.status, e.last_error AS lastError, e.attempt_count AS attemptCount FROM emails e JOIN email_batches b ON b.id=e.batch_id WHERE b.user_id=? AND e.status IN (${statuses.map(() => '?').join(',')}) ORDER BY COALESCE(e.sent_at,e.scheduled_at) DESC LIMIT ? OFFSET ?`,
      [req.session.userId, ...statuses, pageSize, (page - 1) * pageSize],
    );
    const [countRows] = await pool.query<(RowDataPacket & { total: number })[]>(
      `SELECT COUNT(*) AS total
       FROM emails e
       JOIN email_batches b ON b.id = e.batch_id
       WHERE b.user_id = ? AND e.status IN (${statuses.map(() => '?').join(',')})`,
      [req.session.userId, ...statuses],
    );
    res.json({ data: rows, page, pageSize, total: Number(countRows[0]?.total ?? 0) });
  } catch (error) {
    next(error);
  }
});

router.delete('/:emailId', requireAuth, async (req, res, next) => {
  const emailId = z.string().uuid().safeParse(req.params.emailId);
  if (!emailId.success) return res.status(400).json({ message: 'Invalid email ID' });

  const connection = await pool.getConnection();
  try {
    await connection.beginTransaction();
    const [rows] = await connection.query<
      (RowDataPacket & { id: string; bullmqJobId: string; status: string })[]
    >(
      `SELECT e.id, e.bullmq_job_id AS bullmqJobId, e.status
       FROM emails e
       JOIN email_batches b ON b.id = e.batch_id
       WHERE e.id = ? AND b.user_id = ? AND e.status IN ('scheduled', 'sent', 'failed')
       FOR UPDATE`,
      [emailId.data, req.session.userId],
    );
    if (!rows[0]) {
      await connection.rollback();
      return res.status(404).json({ message: 'Email not found or is currently being sent' });
    }
    // Remove a future delayed BullMQ job before its database record. Completed and failed
    // jobs may already have been removed by BullMQ, so there is nothing to cancel for them.
    if (rows[0].status === 'scheduled') {
      const job = await emailQueue.getJob(rows[0].bullmqJobId);
      if (job) await job.remove();
    }
    await connection.query('DELETE FROM email_attempts WHERE email_id = ?', [emailId.data]);
    await connection.query('DELETE FROM emails WHERE id = ?', [emailId.data]);
    await connection.commit();
    await removeEmailFromIndex(emailId.data).catch((error) =>
      console.error('Elasticsearch delete failed', error),
    );
    res.status(204).end();
  } catch (error) {
    await connection.rollback();
    next(error);
  } finally {
    connection.release();
  }
});

router.post('/preview-recipients', requireAuth, upload.single('file'), (req, res, next) => {
  try {
    res.json({ count: parseRecipients(req.file).length });
  } catch (error) {
    next(error);
  }
});
export { router as emailRouter };
