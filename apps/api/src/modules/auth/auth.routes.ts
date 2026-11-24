import { randomUUID } from 'node:crypto';
import { Router } from 'express';
import passport from 'passport';
import { Strategy as GoogleStrategy } from 'passport-google-oauth20';
import { env } from '../../config/env.js';
import { pool } from '../../db/pool.js';
import { requireAuth } from '../../middleware/require-auth.js';
import type { RowDataPacket } from 'mysql2';

const router = Router();

if (env.GOOGLE_CLIENT_ID && env.GOOGLE_CLIENT_SECRET) {
  passport.use(
    new GoogleStrategy(
      {
        clientID: env.GOOGLE_CLIENT_ID,
        clientSecret: env.GOOGLE_CLIENT_SECRET,
        callbackURL: env.GOOGLE_CALLBACK_URL,
      },
      async (_accessToken, _refreshToken, profile, done) => {
        try {
          const email = profile.emails?.[0]?.value;
          if (!email) return done(new Error('Google profile did not include an email address'));
          const name = profile.displayName || email;
          const avatarUrl = profile.photos?.[0]?.value ?? null;
          const [existing] = await pool.query<(RowDataPacket & { id: string })[]>(
            'SELECT id FROM users WHERE google_id = ?',
            [profile.id],
          );
          const userId = existing[0]?.id ?? randomUUID();
          await pool.query(
            `INSERT INTO users (id, google_id, email, name, avatar_url) VALUES (?, ?, ?, ?, ?)
        ON DUPLICATE KEY UPDATE email=VALUES(email), name=VALUES(name), avatar_url=VALUES(avatar_url)`,
            [userId, profile.id, email, name, avatarUrl],
          );
          const [senders] = await pool.query<(RowDataPacket & { id: string })[]>(
            'SELECT id FROM senders WHERE user_id = ? LIMIT 1',
            [userId],
          );
          if (!senders[0])
            await pool.query(
              'INSERT INTO senders (id, user_id, from_name, from_email, hourly_limit) VALUES (?, ?, ?, ?, ?)',
              [
                randomUUID(),
                userId,
                env.SMTP_FROM_NAME,
                env.SMTP_FROM_EMAIL ?? email,
                env.MAX_EMAILS_PER_HOUR_PER_SENDER,
              ],
            );
          done(null, { id: userId });
        } catch (error) {
          done(error as Error);
        }
      },
    ),
  );
  router.get('/google', passport.authenticate('google', { scope: ['profile', 'email'], session: false }));
  router.get(
    '/google/callback',
    passport.authenticate('google', {
      session: false,
      failureRedirect: `${env.WEB_URL}/login?error=google_auth_failed`,
    }),
    (req, res) => {
      req.session.userId = (req.user as { id: string }).id;
      res.redirect(`${env.WEB_URL}/dashboard`);
    },
  );
} else {
  router.get('/google', (_req, res) =>
    res
      .status(503)
      .json({ message: 'Google OAuth is not configured. Set GOOGLE_CLIENT_ID and GOOGLE_CLIENT_SECRET.' }),
  );
}

router.get('/me', requireAuth, async (req, res, next) => {
  try {
    const [rows] = await pool.query<(RowDataPacket & { id: string })[]>(
      'SELECT id, email, name, avatar_url AS avatarUrl FROM users WHERE id = ?',
      [req.session.userId],
    );
    res.json(rows[0] ?? null);
  } catch (error) {
    next(error);
  }
});
router.post('/logout', (req, res, next) =>
  req.session.destroy((error) => (error ? next(error) : res.status(204).end())),
);
export { router as authRouter };
