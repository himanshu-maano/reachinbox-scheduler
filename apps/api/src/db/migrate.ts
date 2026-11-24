import { pool } from './pool.js';

const migration = `
CREATE TABLE IF NOT EXISTS users (
  id CHAR(36) PRIMARY KEY, google_id VARCHAR(255) NOT NULL UNIQUE,
  email VARCHAR(320) NOT NULL UNIQUE, name VARCHAR(255) NOT NULL, avatar_url TEXT NULL,
  created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3), updated_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3)
);
CREATE TABLE IF NOT EXISTS senders (
  id CHAR(36) PRIMARY KEY, user_id CHAR(36) NOT NULL, from_name VARCHAR(255) NOT NULL,
  from_email VARCHAR(320) NOT NULL, hourly_limit INT NOT NULL, is_active BOOLEAN NOT NULL DEFAULT TRUE,
  created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  CONSTRAINT fk_senders_user FOREIGN KEY (user_id) REFERENCES users(id), UNIQUE KEY uq_sender_user_email (user_id, from_email)
);
CREATE TABLE IF NOT EXISTS slack_connections (
  id CHAR(36) PRIMARY KEY, user_id CHAR(36) NOT NULL UNIQUE, workspace_id VARCHAR(255) NOT NULL,
  workspace_name VARCHAR(255) NULL, access_token TEXT NOT NULL, channel_id VARCHAR(255) NULL,
  connected_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3), revoked_at DATETIME(3) NULL,
  CONSTRAINT fk_slack_user FOREIGN KEY (user_id) REFERENCES users(id)
);
CREATE TABLE IF NOT EXISTS email_batches (
  id CHAR(36) PRIMARY KEY, user_id CHAR(36) NOT NULL, sender_id CHAR(36) NOT NULL,
  subject VARCHAR(998) NOT NULL, body TEXT NOT NULL, requested_start_at DATETIME(3) NOT NULL,
  delay_between_ms INT NOT NULL, hourly_limit INT NOT NULL, total_recipients INT NOT NULL,
  created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  CONSTRAINT fk_batches_user FOREIGN KEY (user_id) REFERENCES users(id), CONSTRAINT fk_batches_sender FOREIGN KEY (sender_id) REFERENCES senders(id)
);
CREATE TABLE IF NOT EXISTS emails (
  id CHAR(36) PRIMARY KEY, batch_id CHAR(36) NOT NULL, sender_id CHAR(36) NOT NULL,
  recipient_email VARCHAR(320) NOT NULL, subject VARCHAR(998) NOT NULL, body TEXT NOT NULL,
  scheduled_at DATETIME(3) NOT NULL, sent_at DATETIME(3) NULL,
  status ENUM('scheduled','processing','sent','failed') NOT NULL DEFAULT 'scheduled',
  bullmq_job_id VARCHAR(255) NULL UNIQUE, provider_message_id VARCHAR(998) NULL,
  attempt_count INT NOT NULL DEFAULT 0, last_error TEXT NULL, sequence_number INT NOT NULL,
  created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3), updated_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3),
  CONSTRAINT fk_emails_batch FOREIGN KEY (batch_id) REFERENCES email_batches(id), CONSTRAINT fk_emails_sender FOREIGN KEY (sender_id) REFERENCES senders(id),
  UNIQUE KEY uq_batch_recipient (batch_id, recipient_email), KEY ix_emails_scheduled (status, scheduled_at), KEY ix_emails_sender_status (sender_id, status, scheduled_at)
);
CREATE TABLE IF NOT EXISTS email_attempts (
  id CHAR(36) PRIMARY KEY, email_id CHAR(36) NOT NULL, attempt_number INT NOT NULL,
  started_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3), completed_at DATETIME(3) NULL,
  outcome ENUM('processing','sent','failed','deferred') NOT NULL, error_message TEXT NULL, smtp_message_id VARCHAR(998) NULL,
  CONSTRAINT fk_attempts_email FOREIGN KEY (email_id) REFERENCES emails(id), UNIQUE KEY uq_email_attempt (email_id, attempt_number)
);`;

async function main() {
  await pool.query(migration);
  await pool.end();
  console.log('Database migrated');
}
main().catch((error) => {
  console.error(error);
  process.exit(1);
});
