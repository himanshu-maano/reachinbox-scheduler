import { app } from './app.js';
import { env } from './config/env.js';
import { pool } from './db/pool.js';
import { redis } from './queue/connection.js';

const server = app.listen(env.API_PORT, () =>
  console.log(`API listening on http://localhost:${env.API_PORT}`),
);
async function shutdown() {
  server.close();
  await pool.end();
  await redis.quit();
}
process.on('SIGTERM', shutdown);
process.on('SIGINT', shutdown);
