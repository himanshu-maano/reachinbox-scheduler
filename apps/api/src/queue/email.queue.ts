import { Queue } from 'bullmq';
import { redis } from './connection.js';

export interface EmailJobData {
  emailId: string;
}
export const EMAIL_QUEUE_NAME = 'email-delivery';
export const emailQueue = new Queue<EmailJobData>(EMAIL_QUEUE_NAME, { connection: redis });

export async function enqueueEmail(emailId: string, scheduledAt: Date, jobId = `email-${emailId}`) {
  const delay = Math.max(0, scheduledAt.getTime() - Date.now());
  return emailQueue.add(
    'deliver-email',
    { emailId },
    {
      jobId,
      delay,
      attempts: 3,
      backoff: { type: 'exponential', delay: 5_000 },
      removeOnComplete: { age: 86_400 },
      removeOnFail: false,
    },
  );
}
