import { WebClient } from '@slack/web-api';
import { env } from '../config/env.js';
import { pool } from '../db/pool.js';
import type { RowDataPacket } from 'mysql2';

export async function notifyRateLimit(userId: string, senderEmail: string, limit: number) {
  const [rows] = await pool.query<(RowDataPacket & { access_token: string; channel_id: string | null })[]>(
    'SELECT access_token, channel_id FROM slack_connections WHERE user_id=? AND revoked_at IS NULL LIMIT 1',
    [userId],
  );
  const connection = rows[0];
  const channel = connection?.channel_id ?? env.SLACK_ALERT_CHANNEL;
  if (!connection || !channel) return false;
  await new WebClient(connection.access_token).chat.postMessage({
    channel,
    text: `⚠️ Hourly rate limit reached for ${senderEmail}. The sender is capped at ${limit} emails/hour; remaining messages have been deferred to the next available window.`,
  });
  return true;
}
