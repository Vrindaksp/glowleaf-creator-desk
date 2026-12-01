// SINGLE SOURCE OF TRUTH for the database schema.
// db/schema.sql is generated from this file:  npm run db:migrate -- --write-sql
// Everything is IF NOT EXISTS, so it is safe to run on every cold start and from the Neon SQL editor.
// Do not put semicolons inside comments or string literals: statements are split on ";" + newline.

export const SCHEMA_SQL = `-- Glowleaf creator outreach: Neon / Postgres schema (generated from src/lib/schema.ts, do not edit by hand).

CREATE TABLE IF NOT EXISTS gmail_connection (
  id                integer PRIMARY KEY DEFAULT 1 CHECK (id = 1),
  email             text NOT NULL,
  refresh_token_enc text NOT NULL,
  access_token_enc  text,
  access_expires_at timestamptz,
  scope             text,
  needs_reconnect   boolean NOT NULL DEFAULT false,
  connected_at      timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS runs (
  id               uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  mode             text NOT NULL CHECK (mode IN ('live', 'sandbox')),
  status           text NOT NULL DEFAULT 'ACTIVE' CHECK (status IN ('ACTIVE', 'COMPLETED')),
  source_name      text,
  sender_email     text,
  base_url         text,
  created_at       timestamptz NOT NULL DEFAULT now(),
  completed_at     timestamptz,
  summary_sent_at  timestamptz,
  finalizing_until timestamptz
);

CREATE TABLE IF NOT EXISTS invitations (
  id                 uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  run_id             uuid NOT NULL REFERENCES runs(id) ON DELETE CASCADE,
  position           integer NOT NULL,
  invite_id          text NOT NULL,
  creator_id         text NOT NULL,
  creator_name       text NOT NULL,
  creator_email      text NOT NULL,
  niche              text,
  campaign           text NOT NULL,
  deliverables       text NOT NULL,
  post_deadline      text NOT NULL,
  manager_email      text NOT NULL,
  standard_fee       numeric NOT NULL,
  max_fee            numeric NOT NULL,
  status             text NOT NULL DEFAULT 'PENDING'
                     CHECK (status IN ('PENDING', 'AWAITING_REPLY', 'CONFIRMED', 'DECLINED', 'NO_RESPONSE', 'ESCALATED')),
  current_offer      numeric NOT NULL,
  final_fee          numeric,
  counter_sent       boolean NOT NULL DEFAULT false,
  clarification_sent boolean NOT NULL DEFAULT false,
  reminder_sent      boolean NOT NULL DEFAULT false,
  do_not_contact     boolean NOT NULL DEFAULT false,
  escalation_reason  text,
  note               text,
  thread_id          text,
  last_rfc_id        text,
  last_outbound_at   timestamptz,
  last_error         text,
  locked_until       timestamptz,
  created_at         timestamptz NOT NULL DEFAULT now(),
  updated_at         timestamptz NOT NULL DEFAULT now(),
  UNIQUE (run_id, invite_id),
  -- Last line of defence for the core rule: an agreed fee can never exceed the approved maximum.
  CHECK (final_fee IS NULL OR final_fee <= max_fee)
);

CREATE INDEX IF NOT EXISTS invitations_run_idx ON invitations (run_id, position);

CREATE TABLE IF NOT EXISTS messages (
  id                  uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  run_id              uuid NOT NULL REFERENCES runs(id) ON DELETE CASCADE,
  invitation_id       uuid REFERENCES invitations(id) ON DELETE CASCADE,
  direction           text NOT NULL CHECK (direction IN ('outbound', 'inbound')),
  kind                text NOT NULL,
  from_email          text,
  to_email            text,
  subject             text NOT NULL,
  body                text NOT NULL,
  delivery            text NOT NULL CHECK (delivery IN ('sent', 'sandbox', 'failed', 'received')),
  provider_message_id text,
  rfc_message_id      text,
  thread_id           text,
  interpretation      jsonb,
  source              text,
  error               text,
  retries             integer NOT NULL DEFAULT 0,
  created_at          timestamptz NOT NULL DEFAULT now()
);

CREATE UNIQUE INDEX IF NOT EXISTS messages_provider_uq ON messages (provider_message_id) WHERE provider_message_id IS NOT NULL;

CREATE INDEX IF NOT EXISTS messages_run_idx ON messages (run_id, created_at);

CREATE TABLE IF NOT EXISTS events (
  id            bigserial PRIMARY KEY,
  run_id        uuid NOT NULL REFERENCES runs(id) ON DELETE CASCADE,
  invitation_id uuid REFERENCES invitations(id) ON DELETE CASCADE,
  type          text NOT NULL,
  detail        text NOT NULL DEFAULT '',
  created_at    timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS events_run_idx ON events (run_id, id);

CREATE TABLE IF NOT EXISTS suppressions (
  email      text PRIMARY KEY,
  reason     text,
  created_at timestamptz NOT NULL DEFAULT now()
);
`;

/** Neon's HTTP driver runs one statement per call, so split on statement-ending semicolons. */
export const SCHEMA_STATEMENTS: string[] = SCHEMA_SQL.split(/;\s*\n/)
  .map((s) => s.trim())
  .filter((s) => /\bCREATE\b/i.test(s));
