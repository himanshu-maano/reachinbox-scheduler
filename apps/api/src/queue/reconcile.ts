import type { RowDataPacket } from 'mysql2';
import { pool } from '../db/pool.js';
import { emailQueue, enqueueEmail } from './email.queue.js';

type PendingEmail = RowDataPacket & { id: string; scheduled_at: string; bullmq_job_id: string | null };

/** Restores missing jobs after an interruption between the DB commit and queue insertion. */
export async function reconcileScheduledEmails() {
  const [rows] = await pool.query<PendingEmail[]>(
    "SELECT id, scheduled_at, bullmq_job_id FROM emails WHERE status='scheduled' ORDER BY scheduled_at ASC LIMIT 1000",
  );
  let restored = 0;
  for (const row of rows) {
    const jobId = row.bullmq_job_id ?? `email-${row.id}`;
    if (await emailQueue.getJob(jobId)) continue;
    await enqueueEmail(row.id, new Date(row.scheduled_at), jobId);
    if (!row.bullmq_job_id) await pool.query('UPDATE emails SET bullmq_job_id=? WHERE id=?', [jobId, row.id]);
    restored += 1;
  }
  return restored;
}
