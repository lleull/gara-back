import {
  pgTable,
  uuid,
  text,
  timestamp,
  pgEnum,
  index,
  uniqueIndex,
  integer,
  doublePrecision,
} from 'drizzle-orm/pg-core';
import { sql } from 'drizzle-orm';

export const tripStatus = pgEnum('trip_status', ['active', 'completed', 'cancelled']);

export const users = pgTable(
  'users',
  {
    id: uuid('id').primaryKey().default(sql`gen_random_uuid()`),
    firebaseUid: text('firebase_uid').unique(),
    email: text('email').notNull(),
    displayName: text('display_name'),
    phoneNumber: text('phone_number'),
    photoUrl: text('photo_url'),
    homeLabel: text('home_label'),
    homeAddress: text('home_address'),
    workLabel: text('work_label'),
    workAddress: text('work_address'),
    reputation: integer('reputation').notNull().default(0),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => ({
    emailIdx: uniqueIndex('users_email_idx').on(t.email),
  }),
);

export const trips = pgTable(
  'trips',
  {
    id: uuid('id').primaryKey().default(sql`gen_random_uuid()`),
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    // Origin (canonical): text + GPS coordinates
    origin: text('origin'),
    originAddress: text('origin_address'),
    originLat: doublePrecision('origin_lat'),
    originLng: doublePrecision('origin_lng'),
    // Legacy alias kept for backward compat
    startLocation: text('start_location'),
    // Destination: text + GPS coordinates (geocoded on client)
    destination: text('destination').notNull(),
    destinationAddress: text('destination_address'),
    destLat: doublePrecision('dest_lat'),
    destLng: doublePrecision('dest_lng'),
    // Trip metadata
    departureAt: timestamp('departure_at', { withTimezone: true }),
    notes: text('notes'),
    status: tripStatus('status').notNull().default('active'),
    // Meetup tracking
    meetupPartnerId: uuid('meetup_partner_id').references(() => users.id, { onDelete: 'set null' }),
    meetupInitiatedAt: timestamp('meetup_initiated_at', { withTimezone: true }),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => ({
    destinationIdx: index('trips_destination_idx').on(t.destination),
    userIdx: index('trips_user_idx').on(t.userId),
  }),
);

export type User = typeof users.$inferSelect;
export type NewUser = typeof users.$inferInsert;
export type Trip = typeof trips.$inferSelect;
export type NewTrip = typeof trips.$inferInsert;
