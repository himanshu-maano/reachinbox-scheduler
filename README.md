# ReachInbox Scheduler

A full-stack scheduled-email service built for the ReachInbox assessment. It uses MySQL as the source of truth, Redis/BullMQ for durable delayed delivery, Ethereal SMTP for test sends, Elasticsearch for search, and real Google/Slack OAuth integrations.

## Architecture

```text
React dashboard -> Express API -> MySQL (users, batches, email state)
                         |-> Redis + BullMQ (durable delayed jobs)
BullMQ worker ---------->|-> Ethereal SMTP
                         |-> Elasticsearch (search projection)
                         |-> Slack Web API (rate-limit alerts)
```

The API and worker deliberately run as separate processes. The API accepts and records requests quickly; the worker owns due-job processing and SMTP delivery.

## Run locally — first-time setup

### Prerequisites

Install these first:

- Node.js 20 or newer
- Docker Desktop for Windows/Mac/Linux
- A Google account for OAuth login
- An Ethereal test account for fake SMTP delivery
- A Slack account/workspace only if you want to test Slack alerts

### 1. Clone and install packages

```powershell
git clone <your-private-repository-url>
cd reachinbox-scheduler
npm install
```

### 2. Create your own private `.env` file

The repository includes `.env.example`, which is a safe template. Copy it to create your personal configuration file:

```powershell
Copy-Item .env.example .env
```

Open `.env` in your editor and fill in **your own** credentials. Do not commit `.env`, send it in chat, or upload it to GitHub.

```text
.env.example  -> safe template; commit this file
.env          -> private credentials; never commit this file
```

The local Docker database is exposed on port `3307`, so leave this value unchanged unless you also change `docker-compose.yml`:

```env
MYSQL_PORT=3307
```

### 3. Configure Google OAuth login

1. Create a Google Cloud project.
2. Configure the Google Auth Platform consent screen and add your Google email as a test user.
3. Create a **Web application** OAuth client.
4. Add this exact authorized redirect URI:

```text
http://localhost:4000/api/auth/google/callback
```

5. Copy the Client ID and Client Secret into `.env`:

```env
GOOGLE_CLIENT_ID=your-client-id.apps.googleusercontent.com
GOOGLE_CLIENT_SECRET=your-google-client-secret
GOOGLE_CALLBACK_URL=http://localhost:4000/api/auth/google/callback
```

Google testing-mode projects only allow accounts listed as test users to sign in. A person running their own clone should use their own Google OAuth project/credentials, or be explicitly added as a test user.

### 4. Configure Ethereal SMTP

Create a free test account at [Ethereal Email](https://ethereal.email/create). Ethereal safely catches messages for preview; it does not deliver emails to real recipients.

Copy the displayed Ethereal account values into `.env`:

```env
SMTP_HOST=smtp.ethereal.email
SMTP_PORT=587
SMTP_USER=your-ethereal-username
SMTP_PASS=your-ethereal-password
SMTP_FROM_EMAIL=your-ethereal-email-address
SMTP_FROM_NAME=ReachInbox Scheduler
```

Usually, `SMTP_USER` and `SMTP_FROM_EMAIL` are the same Ethereal email address.

### 5. Optional: configure Slack rate-limit alerts

Create a Slack app with the `chat:write` bot scope. Add this OAuth redirect URL:

```text
http://localhost:4000/api/slack/callback
```

Add the credentials and destination channel ID to `.env`:

```env
SLACK_CLIENT_ID=your-slack-client-id
SLACK_CLIENT_SECRET=your-slack-client-secret
SLACK_REDIRECT_URI=http://localhost:4000/api/slack/callback
SLACK_ALERT_CHANNEL=C0123456789
```

Install the Slack app in the workspace, then invite the bot to the alert channel, for example:

```text
/invite @ReachInbox Scheduler
```

If Slack is not configured, email scheduling still works; rate-limit notifications are simply skipped safely.

### 6. Start Docker services and migrate the database

Start Docker Desktop, wait until its engine is running, then execute:

```powershell
docker compose up -d
docker compose ps
npm run db:migrate --workspace=@reachinbox/api
```

`docker compose ps` should show MySQL and Redis as healthy, with Elasticsearch running.

### 7. Start the application

Run each command in its own terminal and leave all three terminals open while testing:

```powershell
npm run dev:api
```

```powershell
npm run dev:worker
```

```powershell
npm run dev:web
```

Open these URLs:

```text
Frontend:   http://localhost:5173
API health: http://localhost:4000/api/health
Bull Board: http://localhost:4000/admin/queues
```

## Daily development commands

```powershell
# Format all source files consistently
npm run format

# Check formatting without changing files
npm run format:check

# Type-check and build both backend and frontend
npm run build

# Stop containers without deleting data
docker compose down
```

Do **not** run `docker compose down -v` unless you intentionally want to erase all local MySQL, Redis, and Elasticsearch data.

## Reliability decisions

### Persistence and restart recovery

Each recipient is persisted before it is queued. Its BullMQ job has deterministic ID `email-<database-email-id>`. Redis is configured with append-only-file persistence and a Docker volume, so delayed jobs remain after an API/worker restart. MySQL tracks terminal `sent`/`failed` state independently of BullMQ.

### Idempotency

The worker atomically claims a record with `UPDATE ... WHERE status='scheduled'` before SMTP work. Other workers then skip it. Combined with a deterministic first job ID and persisted SMTP message ID/attempt records, this prevents normal duplicate sends.

SMTP itself is inherently at-least-once: a process crash after an SMTP server accepts a message but before MySQL is updated cannot be fully eliminated without a provider-level idempotency key. This is documented rather than hidden.

### Delay, concurrency, and rate limit

- `WORKER_CONCURRENCY` controls parallel BullMQ job handling.
- The BullMQ worker limiter enforces `MIN_SEND_INTERVAL_MS` between sends globally (default: 2 seconds).
- Before a sender is allowed to send, a Redis Lua script atomically checks/increments a rolling one-hour key, safe across worker processes.
- When a cap is reached, the job is deferred until that sender's rolling window expires (for example, 05:26 resumes at approximately 06:26), with a sequence offset. It is never dropped.
- A Redis `SET NX` key ensures Slack receives at most one rate-limit notification per sender per rolling window.

## Feature map

| Requirement          | Implementation                                                                            |
| -------------------- | ----------------------------------------------------------------------------------------- |
| Persistent scheduler | BullMQ delayed jobs + Redis AOF volume                                                    |
| Relational state     | MySQL with raw `mysql2` queries                                                           |
| Test SMTP            | Nodemailer with Ethereal SMTP                                                             |
| Queue monitoring     | Bull Board at `/admin/queues`                                                             |
| Authentication       | Google OAuth, HTTP-only session cookie                                                    |
| Rate-limit alert     | Slack OAuth + `chat.postMessage`                                                          |
| Search               | Elasticsearch indexes scheduled and sent emails; dashboard search by recipient or subject |
| Dashboard            | React, TypeScript, Tailwind, CSV compose flow, scheduled/sent tables                      |

## API endpoints

| Endpoint                                         | Purpose                                                 |
| ------------------------------------------------ | ------------------------------------------------------- |
| `POST /api/emails/batches`                       | Create a scheduled batch from a recipient file.         |
| `GET /api/emails?status=scheduled\|sent\|failed` | List the current user's emails.                         |
| `GET /api/search?q=<recipient-or-subject>`       | Search that user's scheduled and sent email projection. |
| `GET /api/senders`                               | List active sender identities for the compose form.     |
| `GET /api/health`                                | Health check.                                           |

All dashboard dates use India Standard Time (`Asia/Kolkata`); timestamps are stored and queued in UTC. Slack rate-limit alerts are delivered at most once per sender per rolling one-hour window.
