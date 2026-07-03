import { z } from 'zod';

const trimmed = z.string().trim();

export const upsertUserSchema = z.object({
  firebaseUid: trimmed.min(1).optional(),
  email: trimmed.email(),
  displayName: trimmed.min(1).max(120).nullable().optional(),
  phoneNumber: trimmed.max(40).nullable().optional(),
  photoUrl: trimmed.url().nullable().optional(),
  homeLabel: trimmed.max(80).nullable().optional(),
  homeAddress: trimmed.max(200).nullable().optional(),
  workLabel: trimmed.max(80).nullable().optional(),
  workAddress: trimmed.max(200).nullable().optional(),
});

export const updateUserSchema = upsertUserSchema.partial();

export const createTripSchema = z.object({
  origin: trimmed.min(1).max(120).nullable().optional(),
  originAddress: trimmed.max(200).nullable().optional(),
  originLat: z.number().nullable().optional(),
  originLng: z.number().nullable().optional(),
  startLocation: trimmed.min(1).max(120).nullable().optional(), // legacy alias
  destination: trimmed.min(1).max(120),
  destinationAddress: trimmed.max(200).nullable().optional(),
  destLat: z.number().nullable().optional(),
  destLng: z.number().nullable().optional(),
  departureAt: z.string().datetime().nullable().optional(),
  notes: trimmed.max(500).nullable().optional(),
});

export type UpsertUserInput = z.infer<typeof upsertUserSchema>;
export type UpdateUserInput = z.infer<typeof updateUserSchema>;
export type CreateTripInput = z.infer<typeof createTripSchema>;
