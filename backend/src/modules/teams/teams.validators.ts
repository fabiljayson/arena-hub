import { z } from 'zod';

export const teamCreateSchema = z.object({
  name: z.string().min(2).max(80),
  tag: z.string().min(2).max(16).regex(/^[A-Za-z0-9]+$/, 'Tag invalide (alphanumérique)'),
  gameId: z.number().int().positive().optional().nullable(),
});

export const teamUpdateSchema = z.object({
  name: z.string().min(2).max(80).optional(),
  tag: z.string().min(2).max(16).regex(/^[A-Za-z0-9]+$/).optional(),
  logoUrl: z.string().url().max(500).optional().nullable(),
  gameId: z.number().int().positive().optional().nullable(),
});

export const inviteSchema = z.object({
  email: z.string().email().optional(),
  userId: z.number().int().positive().optional(),
}).refine((d) => d.email || d.userId, { message: 'email ou userId requis' });

export const transferSchema = z.object({
  newCaptainId: z.number().int().positive(),
});
