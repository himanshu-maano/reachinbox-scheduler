import { randomUUID } from 'node:crypto';
import { Router } from 'express';
import { env } from '../../config/env.js';
import { requireAuth } from '../../middleware/require-auth.js';
import { pool } from '../../db/pool.js';
import type { RowDataPacket } from 'mysql2';

const router = Router();
router.get('/connect', requireAuth, (req, res) => {
  if (!env.SLACK_CLIENT_ID || !env.SLACK_CLIENT_SECRET)
    return res.status(503).json({ message: 'Slack OAuth is not configured.' });
  const state = randomUUID();
  req.session.slackState = state;
  const params = new URLSearchParams({
    client_id: env.SLACK_CLIENT_ID,
    scope: 'chat:write',
    redirect_uri: env.SLACK_REDIRECT_URI,
    state,
  });
  res.redirect(`https://slack.com/oauth/v2/authorize?${params}`);
});
router.get('/callback', async (req, res, next) => {
  try {
    const code = typeof req.query.code === 'string' ? req.query.code : '';
    const state = typeof req.query.state === 'string' ? req.query.state : '';
    if (!req.session.userId || !code || state !== req.session.slackState)
      return res.redirect(`${env.WEB_URL}/dashboard?slack=failed`);
    const body = new URLSearchParams({
      client_id: env.SLACK_CLIENT_ID!,
      client_secret: env.SLACK_CLIENT_SECRET!,
      code,
      redirect_uri: env.SLACK_REDIRECT_URI,
    });
    const response = await fetch('https://slack.com/api/oauth.v2.access', {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body,
    });
    const data = (await response.json()) as {
      ok: boolean;
      error?: string;
      access_token?: string;
      team?: { id: string; name: string };
    };
    if (!data.ok || !data.access_token || !data.team)
      throw new Error(data.error ?? 'Slack authorization failed');
    await pool.query(
      `INSERT INTO slack_connections (id, user_id, workspace_id, workspace_name, access_token, channel_id) VALUES (?, ?, ?, ?, ?, ?)
      ON DUPLICATE KEY UPDATE workspace_id=VALUES(workspace_id), workspace_name=VALUES(workspace_name), access_token=VALUES(access_token), channel_id=VALUES(channel_id), revoked_at=NULL, connected_at=NOW(3)`,
      [
        randomUUID(),
        req.session.userId,
        data.team.id,
        data.team.name,
        data.access_token,
        env.SLACK_ALERT_CHANNEL ?? null,
      ],
    );
    delete req.session.slackState;
    res.redirect(`${env.WEB_URL}/dashboard?slack=connected`);
  } catch (error) {
    next(error);
  }
});
router.get('/connection', requireAuth, async (req, res, next) => {
  try {
    const [rows] = await pool.query<RowDataPacket[]>(
      'SELECT workspace_name AS workspaceName, channel_id AS channelId, connected_at AS connectedAt FROM slack_connections WHERE user_id=? AND revoked_at IS NULL',
      [req.session.userId],
    );
    res.json(rows[0] ?? null);
  } catch (error) {
    next(error);
  }
});
router.delete('/connection', requireAuth, async (req, res, next) => {
  try {
    await pool.query('UPDATE slack_connections SET revoked_at=NOW(3) WHERE user_id=?', [req.session.userId]);
    res.status(204).end();
  } catch (error) {
    next(error);
  }
});
export { router as slackRouter };
