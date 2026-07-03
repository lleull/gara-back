import 'dotenv/config';
import pg from 'pg';

const { Pool } = pg;

type SeedUser = {
  id: string;
  email: string;
  displayName: string;
  phoneNumber: string;
};

type SeedTrip = {
  id: string;
  userId: string;
  startLocation: string;
  destination: string;
};

const USERS: SeedUser[] = [
  {
    id: '11111111-1111-1111-1111-111111111111',
    email: 'abeba.test@gara.dev',
    displayName: 'Abeba Tesfaye',
    phoneNumber: '+251911000001',
  },
  {
    id: '22222222-2222-2222-2222-222222222222',
    email: 'biniam.test@gara.dev',
    displayName: 'Biniam Alemu',
    phoneNumber: '+251911000002',
  },
  {
    id: '33333333-3333-3333-3333-333333333333',
    email: 'chaltu.test@gara.dev',
    displayName: 'Chaltu Negash',
    phoneNumber: '+251911000003',
  },
];

const TRIPS: SeedTrip[] = [
  {
    id: 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaa1',
    userId: USERS[0]!.id,
    startLocation: 'Bole',
    destination: 'Megenagna',
  },
  {
    id: 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaa2',
    userId: USERS[1]!.id,
    startLocation: 'Mekanisa',
    destination: 'Kera',
  },
  {
    id: 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaa3',
    userId: USERS[2]!.id,
    startLocation: 'Merkato',
    destination: 'Lafto',
  },
];

async function main() {
  const connectionString = process.env.DATABASE_URL;
  if (!connectionString) throw new Error('DATABASE_URL is not set');

  const pool = new Pool({
    connectionString,
    ssl: { rejectUnauthorized: false },
  });

  const client = await pool.connect();
  try {
    await client.query('BEGIN');

    for (const u of USERS) {
      await client.query(
        `INSERT INTO users (id, email, display_name, phone_number)
         VALUES ($1, $2, $3, $4)
         ON CONFLICT (email) DO UPDATE
           SET display_name = EXCLUDED.display_name,
               phone_number = EXCLUDED.phone_number,
               updated_at   = now()`,
        [u.id, u.email, u.displayName, u.phoneNumber],
      );
    }

    for (const t of TRIPS) {
      await client.query(
        `INSERT INTO trips (id, user_id, start_location, destination, status)
         VALUES ($1, $2, $3, $4, 'active')
         ON CONFLICT (id) DO UPDATE
           SET start_location = EXCLUDED.start_location,
               destination    = EXCLUDED.destination,
               status         = 'active',
               updated_at     = now()`,
        [t.id, t.userId, t.startLocation, t.destination],
      );
    }

    await client.query('COMMIT');

    console.log('Seeded users:');
    for (const u of USERS) {
      console.log(`  ${u.id}  ${u.displayName.padEnd(18)} ${u.email}`);
    }
    console.log('Seeded active trips:');
    for (const t of TRIPS) {
      console.log(`  ${t.id}  user=${t.userId}  ${t.startLocation} -> ${t.destination}`);
    }
  } catch (err) {
    await client.query('ROLLBACK');
    throw err;
  } finally {
    client.release();
    await pool.end();
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
