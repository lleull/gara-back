import type { Request, Response, NextFunction } from 'express';
import { eq, or } from 'drizzle-orm';
import { db } from '../db/client.js';
import { users, type User } from '../db/schema.js';

declare global {
  // eslint-disable-next-line @typescript-eslint/no-namespace
  namespace Express {
    interface Request {
      identity?: {
        firebaseUid?: string;
        email?: string;
      };
      currentUser?: User;
    }
  }
}

function header(req: Request, name: string): string | undefined {
  const raw = req.header(name);
  if (!raw) return undefined;
  const trimmed = raw.trim();
  return trimmed.length ? trimmed : undefined;
}

export function attachIdentity(req: Request, _res: Response, next: NextFunction) {
  req.identity = {
    firebaseUid: header(req, 'x-firebase-uid'),
    email: header(req, 'x-user-email')?.toLowerCase(),
  };
  next();
}

export async function requireIdentity(
  req: Request,
  res: Response,
  next: NextFunction,
) {
  const identity = req.identity;
  if (!identity?.firebaseUid && !identity?.email) {
    return res
      .status(401)
      .json({ error: 'Missing x-firebase-uid or x-user-email header' });
  }
  next();
}

export async function loadCurrentUser(
  req: Request,
  res: Response,
  next: NextFunction,
) {
  const identity = req.identity;
  if (!identity?.firebaseUid && !identity?.email) {
    return res
      .status(401)
      .json({ error: 'Missing x-firebase-uid or x-user-email header' });
  }
  const filters = [] as ReturnType<typeof eq>[];
  if (identity.firebaseUid) filters.push(eq(users.firebaseUid, identity.firebaseUid));
  if (identity.email) filters.push(eq(users.email, identity.email));

  const where = filters.length === 1 ? filters[0]! : or(...filters)!;
  const rows = await db.select().from(users).where(where).limit(1);
  const found = rows[0];
  if (!found) {
    return res.status(404).json({ error: 'Profile not found' });
  }
  req.currentUser = found;
  next();
}
