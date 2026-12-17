import { z } from 'zod';

const participantSchema = z.object({
  side: z.union([z.literal(1), z.literal(2)]),
  participantType: z.enum(['user', 'team']),
  userId: z.number().int().positive().optional(),
  teamId: z.number().int().positive().optional(),
}).refine(
  (p) => (p.participantType === 'user' ? !!p.userId : !!p.teamId),
  { message: 'userId requis pour un joueur, teamId pour une équipe' },
);

export const createMatchSchema = z.object({
  roundNumber: z.number().int().min(1).max(50),
  position: z.number().int().min(1).max(500).optional(),
  label: z.string().max(120).optional(),
  scheduledAt: z.string().datetime({ offset: true }).optional().nullable(),
  bestOf: z.union([z.literal(1), z.literal(3), z.literal(5), z.literal(7)]).optional().nullable(),
  streamUrl: z.string().url().max(500).optional().nullable(),
  participants: z.array(participantSchema).length(2),
});

export const updateMatchSchema = z.object({
  roundNumber: z.number().int().min(1).max(50).optional(),
  position: z.number().int().min(1).max(500).optional(),
  label: z.string().max(120).optional().nullable(),
  scheduledAt: z.string().datetime({ offset: true }).optional().nullable(),
  bestOf: z.union([z.literal(1), z.literal(3), z.literal(5), z.literal(7)]).optional().nullable(),
  streamUrl: z.string().url().max(500).optional().nullable(),
  status: z.enum(['scheduled', 'live', 'void']).optional(),
});

export const resultSchema = z.object({
  scoreSide1: z.number().int().min(0).max(100),
  scoreSide2: z.number().int().min(0).max(100),
  note: z.string().max(500).optional(),
});

export const walkoverSchema = z.object({
  winnerSide: z.union([z.literal(1), z.literal(2)]),
});

export const disputeSchema = z.object({
  reason: z.string().min(5).max(500),
});

export const resolveDisputeSchema = z.object({
  decision: z.enum(['uphold', 'overturn']),
  note: z.string().max(500).optional(),
});

export const publishResultsSchema = z.object({
  results: z.array(z.object({
    placement: z.number().int().min(1).max(10000),
    entityType: z.enum(['user', 'team']),
    entityId: z.number().int().positive(),
    points: z.number().int().min(0).max(100000).default(0),
    prizeLabel: z.string().max(200).optional(),
  })).min(1).max(1000),
});
