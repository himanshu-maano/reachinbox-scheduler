import { Router } from 'express';
import type { RowDataPacket } from 'mysql2';
import { pool } from '../../db/pool.js';
import { requireAuth } from '../../middleware/require-auth.js';

const router = Router();

router.get('/', requireAuth, async (req, res, next) => {
  try {
    const [rows] = await pool.query<
      (RowDataPacket & { id: string; fromName: string; fromEmail: string; hourlyLimit: number })[]
    >(
      `SELECT id, from_name AS fromName, from_email AS fromEmail, hourly_limit AS hourlyLimit
       FROM senders
       WHERE user_id = ? AND is_active = TRUE
       ORDER BY created_at ASC`,
      [req.session.userId],
    );
    res.json({ data: rows });
  } catch (error) {
    next(error);
  }
});

export { router as senderRouter };
