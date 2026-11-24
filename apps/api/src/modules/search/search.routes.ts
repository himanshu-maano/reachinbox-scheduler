import { Router } from 'express';
import { z } from 'zod';
import { requireAuth } from '../../middleware/require-auth.js';
import { searchEmails } from '../../services/search.service.js';

const router = Router();
router.get('/', requireAuth, async (req, res, next) => {
  try {
    const q = z.string().min(1).max(200).parse(req.query.q);
    res.json({ data: await searchEmails(req.session.userId!, q) });
  } catch (error) {
    next(error);
  }
});
export { router as searchRouter };
