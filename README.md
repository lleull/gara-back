# gara-backend

Node.js + Express + TypeScript backend for the Gara mobile app (Expo / `Enhid`).
Backed by Neon Postgres via Drizzle ORM.

## What it does

- Stores user **profiles** (name, email, phone, photo URL, optional Firebase UID).
- Stores **trips** (destinations) per user.
- Matches users heading to the **same destination** so the mobile scanning view can
  show real people instead of mocked avatars.

## Quick start

```bash
cd gara-backend
npm install
npm run db:migrate   # creates tables on Neon
npm run dev          # starts the API on http://localhost:4000
```

## Auth model (intentionally simple)

The mobile app already signs users in with Firebase. The backend trusts the
Firebase UID passed in the `x-firebase-uid` request header (and, when present,
falls back to the user's email). That keeps the backend stateless and avoids
running Firebase Admin server-side for now. Swap in proper ID-token verification
when ready.

## Endpoints

### Users

- `POST   /api/users`           — create / upsert a profile
- `GET    /api/users/me`        — read the caller's profile
- `PUT    /api/users/me`        — update the caller's profile
- `GET    /api/users/:id`       — read any user by id

### Trips

- `POST   /api/trips`               — create a trip
- `GET    /api/trips/me`            — list the caller's trips
- `DELETE /api/trips/:id`           — cancel a trip
- `GET    /api/trips/matches?destination=...`
                                    — find other users heading to the same place
- `GET    /api/trips/matches/active` — matches for the caller's most recent active trip
