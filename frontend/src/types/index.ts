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
  | 'draft' | 'published' | 'registration_open' | 'registration_closed'
  | 'check_in' | 'in_progress' | 'completed' | 'archived';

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
  organizerName: string;
}

export interface TournamentDetail extends Omit<TournamentSummary, 'spotsTaken' | 'gameName' | 'platformName' | 'organizerName'> {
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
}

export interface Team {
  id: number;
  name: string;
  tag?: string | null;
  gameId?: number | null;
  role?: string;
  memberCount?: number;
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
