export type EmailStatus = 'scheduled' | 'processing' | 'sent' | 'failed';
export interface ScheduledEmail {
  id: string;
  recipientEmail: string;
  subject: string;
  scheduledAt: string;
  sentAt?: string;
  status: EmailStatus;
  lastError?: string;
  attemptCount: number;
}
export interface User {
  id: string;
  name: string;
  email: string;
  avatarUrl?: string;
}
