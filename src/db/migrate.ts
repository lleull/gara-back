import 'dotenv/config';
import pg from 'pg';

const { Pool } = pg;

const DDL = `
CREATE EXTENSION IF NOT EXISTS pgcrypto;

DO $$ BEGIN
  CREATE TYPE trip_status AS ENUM ('active', 'completed', 'cancelled');
EXCEPTION
  WHEN duplicate_object THEN NULL;
END $$;

CREATE TABLE IF NOT EXISTS users (
  id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  firebase_uid    TEXT UNIQUE,
  email           TEXT NOT NULL,
  display_name    TEXT,
  phone_number    TEXT,
  photo_url       TEXT,
  home_label      TEXT,
  home_address    TEXT,
  work_label      TEXT,
  work_address    TEXT,
  created_at      TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at      TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE UNIQUE INDEX IF NOT EXISTS users_email_idx ON users (email);

CREATE TABLE IF NOT EXISTS trips (
  id                    UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id               UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  start_location        TEXT,
  destination           TEXT NOT NULL,
  destination_address   TEXT,
  departure_at          TIMESTAMPTZ,
  notes                 TEXT,
  status                trip_status NOT NULL DEFAULT 'active',
  created_at            TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at            TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- Migration: add missing columns idempotently
ALTER TABLE trips ADD COLUMN IF NOT EXISTS start_location TEXT;
ALTER TABLE trips ADD COLUMN IF NOT EXISTS origin TEXT;
ALTER TABLE trips ADD COLUMN IF NOT EXISTS origin_address TEXT;
ALTER TABLE trips ADD COLUMN IF NOT EXISTS origin_lat DOUBLE PRECISION;
ALTER TABLE trips ADD COLUMN IF NOT EXISTS origin_lng DOUBLE PRECISION;
ALTER TABLE trips ADD COLUMN IF NOT EXISTS dest_lat DOUBLE PRECISION;
ALTER TABLE trips ADD COLUMN IF NOT EXISTS dest_lng DOUBLE PRECISION;
ALTER TABLE trips ADD COLUMN IF NOT EXISTS meetup_partner_id UUID REFERENCES users(id) ON DELETE SET NULL;
ALTER TABLE trips ADD COLUMN IF NOT EXISTS meetup_initiated_at TIMESTAMPTZ;

ALTER TABLE users ADD COLUMN IF NOT EXISTS reputation INTEGER NOT NULL DEFAULT 0;

-- Back-fill origin from start_location for any existing rows
UPDATE trips SET origin = start_location WHERE origin IS NULL AND start_location IS NOT NULL;

CREATE INDEX IF NOT EXISTS trips_destination_idx ON trips (destination);
CREATE INDEX IF NOT EXISTS trips_user_idx ON trips (user_id);
`;

async function main() {
  const connectionString = process.env.DATABASE_URL;
  if (!connectionString) throw new Error('DATABASE_URL is not set');

  const pool = new Pool({
    connectionString,
    ssl: { rejectUnauthorized: false },
  });

  const client = await pool.connect();
  try {
    console.log('Running migration on Neon...');
    await client.query(DDL);
    console.log('✅ Migration complete.');
  } finally {
    client.release();
    await pool.end();
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
