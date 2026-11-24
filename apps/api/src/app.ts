import express from 'express';
import session from 'express-session';
import passport from 'passport';
import cookieParser from 'cookie-parser';
import cors from 'cors';
import helmet from 'helmet';
import { createBullBoard } from '@bull-board/api';
import { BullMQAdapter } from '@bull-board/api/bullMQAdapter';
import { ExpressAdapter } from '@bull-board/express';
import { env } from './config/env.js';
import { authRouter } from './modules/auth/auth.routes.js';
import { emailRouter } from './modules/emails/email.routes.js';
import { searchRouter } from './modules/search/search.routes.js';
import { emailQueue } from './queue/email.queue.js';
import { slackRouter } from './modules/slack/slack.routes.js';
import { senderRouter } from './modules/senders/sender.routes.js';

export const app = express();
app.set('trust proxy', env.NODE_ENV === 'production');
app.use(helmet({ crossOriginResourcePolicy: false }));
app.use(cors({ origin: env.WEB_URL, credentials: true }));
app.use(express.json());
app.use(cookieParser());
app.use(
  session({
    secret: env.SESSION_SECRET,
    resave: false,
    saveUninitialized: false,
    cookie: {
      httpOnly: true,
      sameSite: 'lax',
      secure: env.NODE_ENV === 'production',
      maxAge: 7 * 24 * 60 * 60 * 1000,
    },
  }),
);
app.use(passport.initialize());
app.get('/api/health', (_req, res) => res.json({ status: 'ok' }));
app.use('/api/auth', authRouter);
app.use('/api/emails', emailRouter);
app.use('/api/search', searchRouter);
app.use('/api/slack', slackRouter);
app.use('/api/senders', senderRouter);
const boardAdapter = new ExpressAdapter();
boardAdapter.setBasePath('/admin/queues');
createBullBoard({ queues: [new BullMQAdapter(emailQueue)], serverAdapter: boardAdapter });
app.use('/admin/queues', boardAdapter.getRouter());
app.use((error: unknown, _req: express.Request, res: express.Response, _next: express.NextFunction) => {
  console.error(error);
  const message = error instanceof Error ? error.message : 'Unexpected server error';
  res
    .status(
      message.includes('required') || message.includes('valid') || message.includes('future') ? 400 : 500,
    )
    .json({ message });
});
