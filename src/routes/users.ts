import { Router, type Request, type Response } from 'express';
import { eq, or, sql } from 'drizzle-orm';
import { db } from '../db/client.js';
import { users } from '../db/schema.js';
import { upsertUserSchema, updateUserSchema } from '../lib/validation.js';
import { loadCurrentUser } from '../middleware/auth.js';

export const usersRouter = Router();

function serializeUser(u: typeof users.$inferSelect) {
  return {
    id: u.id,
    firebaseUid: u.firebaseUid,
    email: u.email,
    displayName: u.displayName,
    phoneNumber: u.phoneNumber,
    photoUrl: u.photoUrl,
    reputation: u.reputation ?? 0,
    home:
      u.homeLabel || u.homeAddress
        ? { label: u.homeLabel ?? '', address: u.homeAddress ?? '' }
        : null,
    work:
      u.workLabel || u.workAddress
        ? { label: u.workLabel ?? '', address: u.workAddress ?? '' }
        : null,
    createdAt: u.createdAt,
    updatedAt: u.updatedAt,
  };
}

// Create or upsert a profile. Idempotent on firebase_uid or email.
usersRouter.post('/', async (req: Request, res: Response) => {
  const parsed = upsertUserSchema.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({ error: 'Invalid body', issues: parsed.error.issues });
  }
  const input = parsed.data;
  const email = input.email.toLowerCase();

  const matchers = [] as ReturnType<typeof eq>[];
  if (input.firebaseUid) matchers.push(eq(users.firebaseUid, input.firebaseUid));
  matchers.push(eq(users.email, email));
  const where = matchers.length === 1 ? matchers[0]! : or(...matchers)!;

  const existingRows = await db.select().from(users).where(where).limit(1);
  const existing = existingRows[0];

  if (existing) {
    const [updated] = await db
      .update(users)
      .set({
        firebaseUid: input.firebaseUid ?? existing.firebaseUid,
        email,
        displayName: input.displayName ?? existing.displayName,
        phoneNumber: input.phoneNumber ?? existing.phoneNumber,
        photoUrl: input.photoUrl ?? existing.photoUrl,
        homeLabel: input.homeLabel ?? existing.homeLabel,
        homeAddress: input.homeAddress ?? existing.homeAddress,
        workLabel: input.workLabel ?? existing.workLabel,
        workAddress: input.workAddress ?? existing.workAddress,
        updatedAt: sql`now()`,
      })
      .where(eq(users.id, existing.id))
      .returning();
    return res.status(200).json({ user: serializeUser(updated!) });
  }

  const [created] = await db
    .insert(users)
    .values({
      firebaseUid: input.firebaseUid,
      email,
      displayName: input.displayName ?? null,
      phoneNumber: input.phoneNumber ?? null,
      photoUrl: input.photoUrl ?? null,
      homeLabel: input.homeLabel ?? null,
      homeAddress: input.homeAddress ?? null,
      workLabel: input.workLabel ?? null,
      workAddress: input.workAddress ?? null,
    })
    .returning();
  return res.status(201).json({ user: serializeUser(created!) });
});

usersRouter.get('/me', loadCurrentUser, (req: Request, res: Response) => {
  return res.json({ user: serializeUser(req.currentUser!) });
});

usersRouter.put('/me', loadCurrentUser, async (req: Request, res: Response) => {
  const parsed = updateUserSchema.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({ error: 'Invalid body', issues: parsed.error.issues });
  }
  const input = parsed.data;
  const current = req.currentUser!;

  const [updated] = await db
    .update(users)
    .set({
      firebaseUid: input.firebaseUid ?? current.firebaseUid,
      email: input.email ? input.email.toLowerCase() : current.email,
      displayName: input.displayName ?? current.displayName,
      phoneNumber: input.phoneNumber ?? current.phoneNumber,
      photoUrl: input.photoUrl ?? current.photoUrl,
      homeLabel: input.homeLabel ?? current.homeLabel,
      homeAddress: input.homeAddress ?? current.homeAddress,
      workLabel: input.workLabel ?? current.workLabel,
      workAddress: input.workAddress ?? current.workAddress,
      updatedAt: sql`now()`,
    })
    .where(eq(users.id, current.id))
    .returning();
  return res.json({ user: serializeUser(updated!) });
});

usersRouter.get('/:id', async (req: Request, res: Response) => {
  const id = String(req.params.id ?? '');
  if (!id) return res.status(400).json({ error: 'Missing id' });
  const rows = await db.select().from(users).where(eq(users.id, id)).limit(1);
  const found = rows[0];
  if (!found) return res.status(404).json({ error: 'Not found' });
  return res.json({ user: serializeUser(found) });
});

export { serializeUser };
