import { Router, type Request, type Response } from 'express';
import { and, count, desc, eq, ne, sql } from 'drizzle-orm';
import { db } from '../db/client.js';
import { trips, users } from '../db/schema.js';
import { createTripSchema } from '../lib/validation.js';
import { loadCurrentUser } from '../middleware/auth.js';
import { serializeUser } from './users.js';

export const tripsRouter = Router();

// ─── Haversine distance in metres ───────────────────────────────────────────
function haversineMetres(
  lat1: number, lon1: number,
  lat2: number, lon2: number,
): number {
  const R = 6_371_000; // Earth radius in metres
  const toRad = (d: number) => (d * Math.PI) / 180;
  const dLat = toRad(lat2 - lat1);
  const dLon = toRad(lon2 - lon1);
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLon / 2) ** 2;
  return R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

function serializeTrip(t: typeof trips.$inferSelect) {
  const origin = t.origin ?? t.startLocation ?? '';
  return {
    id: t.id,
    userId: t.userId,
    origin,
    originAddress: t.originAddress ?? null,
    originLat: t.originLat ?? null,
    originLng: t.originLng ?? null,
    startLocation: origin,
    destination: t.destination,
    destinationAddress: t.destinationAddress,
    destLat: t.destLat ?? null,
    destLng: t.destLng ?? null,
    departureAt: t.departureAt,
    notes: t.notes,
    status: t.status,
    meetupPartnerId: t.meetupPartnerId ?? null,
    meetupInitiatedAt: t.meetupInitiatedAt ?? null,
    createdAt: t.createdAt,
    updatedAt: t.updatedAt,
  };
}

// ─── Create trip ────────────────────────────────────────────────────────────
tripsRouter.post('/', loadCurrentUser, async (req: Request, res: Response) => {
  const parsed = createTripSchema.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({ error: 'Invalid body', issues: parsed.error.issues });
  }
  const input = parsed.data;
  const origin = input.origin ?? input.startLocation ?? null;

  const [created] = await db
    .insert(trips)
    .values({
      userId: req.currentUser!.id,
      origin,
      originAddress: input.originAddress ?? null,
      originLat: input.originLat ?? null,
      originLng: input.originLng ?? null,
      startLocation: origin,
      destination: input.destination,
      destinationAddress: input.destinationAddress ?? null,
      destLat: input.destLat ?? null,
      destLng: input.destLng ?? null,
      departureAt: input.departureAt ? new Date(input.departureAt) : null,
      notes: input.notes ?? null,
    })
    .returning();
  return res.status(201).json({ trip: serializeTrip(created!) });
});

// ─── My trips ───────────────────────────────────────────────────────────────
tripsRouter.get('/me', loadCurrentUser, async (req: Request, res: Response) => {
  const rows = await db
    .select()
    .from(trips)
    .where(eq(trips.userId, req.currentUser!.id))
    .orderBy(desc(trips.createdAt));
  return res.json({ trips: rows.map(serializeTrip) });
});

// ─── Initiate meetup ────────────────────────────────────────────────────────
// POST /api/trips/:tripId/meetup  body: { partnerId }
// Records that the current user wants to meet up with a matched traveler.
tripsRouter.post('/:id/meetup', loadCurrentUser, async (req: Request, res: Response) => {
  const tripId = String(req.params.id ?? '');
  const partnerId = String(req.body?.partnerId ?? '');
  if (!tripId || !partnerId) {
    return res.status(400).json({ error: 'tripId and partnerId are required' });
  }

  // Check the partner exists
  const partnerRows = await db.select().from(users).where(eq(users.id, partnerId)).limit(1);
  const partner = partnerRows[0];
  if (!partner) return res.status(404).json({ error: 'Partner not found' });

  const [updated] = await db
    .update(trips)
    .set({
      meetupPartnerId: partnerId,
      meetupInitiatedAt: sql`now()`,
      updatedAt: sql`now()`,
    })
    .where(and(eq(trips.id, tripId), eq(trips.userId, req.currentUser!.id)))
    .returning();

  if (!updated) return res.status(404).json({ error: 'Trip not found' });

  return res.json({
    trip: serializeTrip(updated),
    partner: serializeUser(partner),
  });
});

// ─── Cancel trip ────────────────────────────────────────────────────────────
// DELETE /api/trips/:id  body: { didMeetUp?: boolean }
// When cancelling: if there was a meetup partner and didMeetUp===true,
// increment reputation for BOTH users.
tripsRouter.delete('/:id', loadCurrentUser, async (req: Request, res: Response) => {
  const id = String(req.params.id ?? '');
  if (!id) return res.status(400).json({ error: 'Missing id' });

  // Fetch the trip first to check meetup state
  const tripRows = await db.select().from(trips)
    .where(and(eq(trips.id, id), eq(trips.userId, req.currentUser!.id)))
    .limit(1);
  const trip = tripRows[0];
  if (!trip) return res.status(404).json({ error: 'Not found' });

  // Did they actually meet up?  Only asked when there was a meetup partner.
  const didMeetUp = trip.meetupPartnerId ? (req.body?.didMeetUp === true) : false;

  // Cancel the trip
  const [updated] = await db
    .update(trips)
    .set({ status: 'cancelled', updatedAt: sql`now()` })
    .where(eq(trips.id, id))
    .returning();

  // If they met up, increment reputation for both users
  if (didMeetUp && trip.meetupPartnerId) {
    await db
      .update(users)
      .set({ reputation: sql`reputation + 1`, updatedAt: sql`now()` })
      .where(eq(users.id, req.currentUser!.id));
    await db
      .update(users)
      .set({ reputation: sql`reputation + 1`, updatedAt: sql`now()` })
      .where(eq(users.id, trip.meetupPartnerId));
  }

  return res.json({
    trip: serializeTrip(updated!),
    reputationIncremented: didMeetUp,
  });
});

// ─── Proximity-based matching ───────────────────────────────────────────────
// Matches = same destination area (within 300m dest coords) AND same origin
// area (within 300m origin coords), excluding caller.
tripsRouter.get('/matches', loadCurrentUser, async (req: Request, res: Response) => {
  const destination = String(req.query.destination ?? '').trim();
  if (!destination) {
    return res.status(400).json({ error: 'destination query param is required' });
  }
  const matches = await loadMatches(req.currentUser!.id, destination, null, null, null, null);
  return res.json({ destination, matches });
});

// ─── Active matches (proximity) ─────────────────────────────────────────────
tripsRouter.get('/matches/active', loadCurrentUser, async (req: Request, res: Response) => {
  const userId = req.currentUser!.id;
  const latestRows = await db
    .select()
    .from(trips)
    .where(and(eq(trips.userId, userId), eq(trips.status, 'active')))
    .orderBy(desc(trips.createdAt))
    .limit(1);
  const latest = latestRows[0];
  if (!latest) {
    return res.json({ destination: null, trip: null, matches: [] });
  }
  const matches = await loadMatches(
    userId,
    latest.destination,
    latest.originLat,
    latest.originLng,
    latest.destLat,
    latest.destLng,
  );
  return res.json({
    destination: latest.destination,
    trip: serializeTrip(latest),
    matches,
  });
});

// ─── Price estimate ─────────────────────────────────────────────────────────
tripsRouter.get('/estimate', async (req: Request, res: Response) => {
  const distanceKm = parseFloat(String(req.query.distanceKm ?? '0'));
  const passengerCount = Math.max(1, parseInt(String(req.query.passengerCount ?? '2'), 10));

  if (isNaN(distanceKm) || distanceKm < 0) {
    return res.status(400).json({ error: 'distanceKm must be a non-negative number' });
  }

  const BASE_FARE = 100;
  const RATE_PER_KM = 70;
  const totalEstimate = Math.round(BASE_FARE + distanceKm * RATE_PER_KM);
  const perPersonEstimate = Math.round(totalEstimate / passengerCount);

  return res.json({
    totalEstimate,
    perPersonEstimate,
    baseFare: BASE_FARE,
    ratePerKm: RATE_PER_KM,
    distanceKm,
    passengerCount,
    currency: 'ETB',
  });
});

// ─── User stats ─────────────────────────────────────────────────────────────
tripsRouter.get('/user-stats/:userId', async (req: Request, res: Response) => {
  const userId = String(req.params.userId ?? '');
  if (!userId) return res.status(400).json({ error: 'Missing userId' });

  const [totalRow] = await db.select({ total: count() }).from(trips).where(eq(trips.userId, userId));
  const [completedRow] = await db.select({ total: count() }).from(trips)
    .where(and(eq(trips.userId, userId), eq(trips.status, 'completed')));
  const [activeRow] = await db.select({ total: count() }).from(trips)
    .where(and(eq(trips.userId, userId), eq(trips.status, 'active')));

  // Also fetch their reputation
  const userRows = await db.select({ reputation: users.reputation }).from(users).where(eq(users.id, userId)).limit(1);

  return res.json({
    userId,
    tripCount: Number(totalRow?.total ?? 0),
    completedTrips: Number(completedRow?.total ?? 0),
    activeTrips: Number(activeRow?.total ?? 0),
    reputation: Number(userRows[0]?.reputation ?? 0),
  });
});

// ─── Helper: load matches with proximity filtering ──────────────────────────
const PROXIMITY_METRES = 300;

async function loadMatches(
  currentUserId: string,
  destination: string,
  myOriginLat: number | null,
  myOriginLng: number | null,
  myDestLat: number | null,
  myDestLng: number | null,
) {
  // Get all active trips for similar destinations, excluding self
  const rows = await db
    .select({ trip: trips, user: users })
    .from(trips)
    .innerJoin(users, eq(users.id, trips.userId))
    .where(
      and(
        eq(trips.status, 'active'),
        ne(trips.userId, currentUserId),
      ),
    )
    .orderBy(desc(trips.createdAt))
    .limit(200);

  // Filter by proximity: destination within 300m AND origin within 300m
  const filtered = rows.filter((row) => {
    // Text-based fallback: if no coords, match by destination name (case-insensitive)
    const destMatch = row.trip.destination.toLowerCase() === destination.toLowerCase();

    // If we have coordinates for both sides, use 300m proximity
    if (
      myDestLat != null && myDestLng != null &&
      row.trip.destLat != null && row.trip.destLng != null
    ) {
      const destDist = haversineMetres(myDestLat, myDestLng, row.trip.destLat, row.trip.destLng);
      if (destDist > PROXIMITY_METRES && !destMatch) return false;

      // Also check origin proximity if coords available
      if (
        myOriginLat != null && myOriginLng != null &&
        row.trip.originLat != null && row.trip.originLng != null
      ) {
        const originDist = haversineMetres(myOriginLat, myOriginLng, row.trip.originLat, row.trip.originLng);
        if (originDist > PROXIMITY_METRES) return false;
      }
      return true;
    }

    // Fallback to text match
    return destMatch;
  });

  return filtered.slice(0, 50).map((row) => ({
    trip: serializeTrip(row.trip),
    user: serializeUser(row.user),
  }));
}
