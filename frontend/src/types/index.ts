export interface ApiError {
  code: string;
  message: string;
}

export interface User {
  id: number;
  email: string;
  username: string;
  displayName: string;
  avatarUrl?: string | null;
  status: string;
  emailVerifiedAt?: string | null;
  roles: string[];
}

export interface Game { id: number; name: string; slug: string; description?: string | null; imageUrl?: string | null }
export interface Platform { id: number; name: string; slug: string }

export type TournamentStatus =
  | 'draft' | 'published' | 'registration_open' | 'awaiting_review'
  | 'registration_closed' | 'participants_verified' | 'ready_for_bracket'
  | 'bracket_generated' | 'check_in' | 'in_progress' | 'completed'
  | 'archived' | 'cancelled';

export interface TournamentSummary {
  id: number;
  slug: string;
  title: string;
  subtitle?: string | null;
  status: TournamentStatus;
  format: string;
  teamSize: number;
  maxParticipants: number;
  entryFeeCents: number;
  currency: string;
  isFeatured: boolean;
  registrationOpensAt?: string | null;
  registrationClosesAt?: string | null;
  startsAt?: string | null;
  endsAt?: string | null;
  bannerUrl?: string | null;
  gameName: string;
  gameSlug: string;
  platformName: string;
  spotsTaken: number;
  registrationApprovalRequired?: boolean;
  checkInRequired?: boolean;
  checkInOpensAt?: string | null;
  checkInClosesAt?: string | null;
  cancelledAt?: string | null;
  cancelledReason?: string | null;
  organizerName: string;
}

export interface TournamentDetail extends Omit<TournamentSummary, 'spotsTaken' | 'gameName' | 'platformName' | 'organizerName'> {
  gameId: number;
  platformId: number;
  paymentsRequired: boolean;
  gameName: string;
  gameSlug: string;
  platformName: string;
  organizerName: string;
  organizerUsername: string;
  description?: string | null;
  minParticipants: number;
  venue?: string | null;
  timezone: string;
  streamUrl?: string | null;
  eligibility?: string | null;
  anticheatPolicy?: string | null;
  spotsTaken: number;
  spotsLeft: number;
  registrationApprovalRequired?: boolean;
  checkInRequired?: boolean;
  checkInOpensAt?: string | null;
  checkInClosesAt?: string | null;
  cancelledAt?: string | null;
  cancelledReason?: string | null;
  rules: { position: number; content: string }[];
  prizes: { position: number; label: string; amountCents?: number | null; currency?: string | null }[];
  schedule: { position: number; label: string; detail?: string | null; startsAt?: string | null }[];
  myRegistration?: {
    id: number; status: string; kind: string; playerTag?: string | null; passCode?: string | null;
  } | null;
  results: {
    placement: number; points: number; prizeLabel?: string | null;
    entityType: 'user' | 'team'; entityId: number;
    teamName?: string | null; teamTag?: string | null; userName?: string | null;
  }[];
}

export interface Paginated<T> {
  items: T[];
  total: number;
  page: number;
  limit: number;
}

export interface Registration {
  id: number;
  tournamentId: number;
  tournamentTitle?: string;
  status: string;
  kind: string;
  playerTag?: string | null;
  contact?: string | null;
  passCode?: string | null;
  registeredAt?: string;
  gameSlug?: string;
  gameName?: string;
}

export interface Team {
  id: number;
  name: string;
  tag?: string | null;
  gameId?: number | null;
  role?: string;
  memberCount?: number;
  captainId?: number;
}

export interface LegalDocument {
  id: number;
  type: string;
  version: string;
  title: string;
  body: string;
  locale: string;
  publishedAt?: string;
}

// ── Phase 7 : dashboards ────────────────────────────────────────────
export interface Notification {
  id: number;
  type: string;
  title: string;
  body?: string | null;
  data?: unknown;
  readAt?: string | null;
  createdAt: string;
}

export interface PlayerPass {
  code: string;
  issuedAt: string;
  revokedAt?: string | null;
  registrationId: number;
  registrationStatus: string;
  tournamentId: number;
  tournamentSlug: string;
  tournamentTitle: string;
  tournamentStatus: string;
  startsAt?: string | null;
  gameName: string;
  gameSlug?: string;
  teamName?: string | null;
  teamTag?: string | null;
}

export interface TeamDetail extends Team {
  logoUrl?: string | null;
  createdAt?: string;
  captainId?: number;
  captainName?: string;
  gameName?: string | null;
  members: { userId: number; role: string; joinedAt?: string; username: string; displayName: string }[];
}

export interface TeamInvitation {
  id: number;
  status: string;
  expiresAt: string;
  createdAt: string;
  teamId: number;
  teamName: string;
  teamTag?: string | null;
  inviterName?: string;
}

export interface OrganizerRegistration {
  id: number;
  status: string;
  kind: string;
  playerTag?: string | null;
  contact?: string | null;
  registeredAt: string;
  cancelledAt?: string | null;
  userId: number;
  username: string;
  displayName: string;
  email: string;
  teamId?: number | null;
  teamName?: string | null;
  teamTag?: string | null;
  passCode?: string | null;
  checkInCount: number;
  rejectionReason?: string | null;
  statusChangedAt?: string | null;
}

export interface ParticipantPage {
  items: OrganizerRegistration[];
  total: number;
  page: number;
  limit: number;
}

export interface MatchParticipant {
  side: number;
  participantType: 'user' | 'team';
  userId?: number | null;
  teamId?: number | null;
  seed?: number | null;
  score?: number | null;
  result?: 'win' | 'loss' | 'draw' | null;
  userName?: string | null;
  userDisplayName?: string | null;
  teamName?: string | null;
  teamTag?: string | null;
}

export interface Match {
  id: number;
  roundNumber: number;
  position: number;
  label?: string | null;
  status: 'scheduled' | 'live' | 'completed' | 'walkover' | 'void';
  scheduledAt?: string | null;
  bestOf?: number | null;
  streamUrl?: string | null;
  bracketId?: number | null;
  validatedAt?: string | null;
  validatedBy?: number | null;
  openDisputes?: number;
  createdAt: string;
  participants: MatchParticipant[];
}

export interface MatchDispute {
  id: number;
  matchId: number;
  tournamentId: number;
  openedBy: number;
  openedByName?: string | null;
  reason: string;
  status: 'open' | 'upheld' | 'overturned';
  resolutionNote?: string | null;
  resolvedBy?: number | null;
  resolvedAt?: string | null;
  createdAt: string;
}

export interface MyMatchOpponent {
  side: number;
  type: 'user' | 'team';
  userId: number | null;
  teamId: number | null;
  name: string;
  tag?: string | null;
  score?: number | null;
  result?: 'win' | 'loss' | 'draw' | null;
}

export interface MyMatch {
  matchId: number;
  tournamentId: number;
  tournamentTitle: string;
  tournamentStatus: string;
  roundNumber: number;
  position: number;
  label?: string | null;
  status: string;
  scheduledAt?: string | null;
  validatedAt?: string | null;
  mySide: number;
  myScore?: number | null;
  myResult?: 'win' | 'loss' | 'draw' | null;
  opponent?: MyMatchOpponent | null;
  openDisputes: number;
}

export interface RankingEntry {
  entityType: 'user' | 'team';
  entityId: number;
  points: number;
  wins: number;
  losses: number;
  userName?: string | null;
  userDisplayName?: string | null;
  teamName?: string | null;
  teamTag?: string | null;
}

export interface AdminUser {
  id: number;
  email: string;
  username: string;
  displayName: string;
  status: string;
  emailVerifiedAt?: string | null;
  createdAt: string;
  lastLoginAt?: string | null;
  roles?: string | null;
}

export interface OrgApplication {
  id: number;
  orgName: string;
  description?: string | null;
  status: string;
  reviewNote?: string | null;
  createdAt: string;
  reviewedAt?: string | null;
  userId: number;
  username: string;
  displayName: string;
  email: string;
}

export interface AdminTournament {
  id: number;
  slug: string;
  title: string;
  status: string;
  moderationStatus: string;
  isFeatured: boolean;
  createdAt: string;
  organizerName: string;
  gameName: string;
  gameSlug?: string;
}

export interface Report {
  id: number;
  targetType: string;
  targetId: string;
  reason: string;
  details?: string | null;
  status: string;
  createdAt: string;
  resolvedAt?: string | null;
  resolution?: string | null;
  reporterName?: string | null;
  resolverName?: string | null;
}

export interface AuditLog {
  id: number;
  action: string;
  entityType?: string | null;
  entityId?: number | null;
  metadata?: unknown;
  ip?: string | null;
  createdAt: string;
  actorName?: string | null;
}

export interface Analytics {
  users: { total: number; active: number | string; organizers: number };
  tournamentsByStatus: Record<string, number>;
  registrations: number;
  playerPasses: number;
  openReports: number;
}
