import { z } from 'zod';

export const TOURNAMENT_STATUSES = [
  'draft', 'published', 'registration_open', 'awaiting_review',
  'registration_closed', 'participants_verified', 'ready_for_bracket',
  'bracket_generated', 'check_in', 'in_progress', 'completed',
  'archived', 'cancelled',
] as const;

export const REGISTRATION_STATUSES = [
  'pending', 'confirmed', 'checked_in', 'waitlisted', 'cancelled', 'rejected', 'disqualified',
] as const;

export const FORMATS = ['single_elimination', 'double_elimination', 'round_robin', 'group_stage', 'custom'] as const;

const slug = z.string().min(3).max(160).regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/, 'Slug invalide');
const dt = z.string().datetime({ offset: true }).optional().nullable();

export const tournamentCreateSchema = z.object({
  title: z.string().min(3).max(160),
  slug: slug.optional(),
  gameId: z.number().int().positive(),
  platformId: z.number().int().positive(),
  subtitle: z.string().max(300).optional(),
  description: z.string().max(20000).optional(),
  format: z.enum(FORMATS).default('single_elimination'),
  teamSize: z.number().int().min(1).max(10).default(1),
  maxParticipants: z.number().int().min(2).max(10000),
  minParticipants: z.number().int().min(2).max(10000).default(2),
  entryFeeCents: z.number().int().min(0).default(0),
  currency: z.string().length(3).default('XOF'),
  paymentsRequired: z.boolean().default(false),
  registrationApprovalRequired: z.boolean().default(false),
  checkInRequired: z.boolean().default(false),
  checkInOpensAt: dt,
  checkInClosesAt: dt,
  registrationOpensAt: dt,
  registrationClosesAt: dt,
  startsAt: dt,
  endsAt: dt,
  timezone: z.string().max(64).default('Africa/Lagos'),
  venue: z.string().max(200).optional(),
  streamUrl: z.string().url().max(500).optional().nullable(),
  bannerUrl: z.string().max(500).refine(
    (v) => v.startsWith('/') || URL.canParse(v),
    'URL de bannière invalide',
  ).optional().nullable(),
  eligibility: z.string().max(500).optional(),
  anticheatPolicy: z.string().max(500).optional(),
  isFeatured: z.boolean().default(false),
  rules: z.array(z.string().min(1).max(2000)).max(100).default([]),
  prizes: z.array(z.object({
    position: z.number().int().min(1).max(100),
    label: z.string().min(1).max(200),
    amountCents: z.number().int().min(0).optional(),
    currency: z.string().length(3).optional(),
  })).max(100).default([]),
  schedule: z.array(z.object({
    label: z.string().min(1).max(200),
    detail: z.string().max(300).optional(),
    startsAt: dt,
  })).max(100).default([]),
});

export const tournamentUpdateSchema = tournamentCreateSchema.partial().omit({ slug: true });

export const statusTransitionSchema = z.object({
  status: z.enum(TOURNAMENT_STATUSES),
  reason: z.string().max(300).optional(),
});

export const closeRegistrationSchema = z.object({
  reason: z.string().max(300).optional(),
});

export const listQuerySchema = z.object({
  status: z.enum(TOURNAMENT_STATUSES).optional(),
  gameId: z.coerce.number().int().positive().optional(),
  platformId: z.coerce.number().int().positive().optional(),
  search: z.string().max(120).optional(),
  featured: z.coerce.boolean().optional(),
  teamSize: z.coerce.number().int().min(1).max(10).optional(),
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(50).default(12),
});

export const registerSchema = z.object({
  playerTag: z.string().min(1).max(64).optional(),
  contact: z.string().max(190).optional(),
  teamId: z.number().int().positive().optional(),
});
