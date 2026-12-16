import { useState } from 'react';

export type GameAssetVariant = 'cover' | 'banner' | 'thumb';

export interface GameAsset {
  cover: string;
  banner: string;
  thumb: string;
}

const BASE = '/assets/games';

// Mapping centralisé : slug DB -> assets locaux (voir assets-manifest.json)
const ASSETS: Record<string, GameAsset> = {
  'ea-sports-fc-26': {
    cover: `${BASE}/ea-sports-fc-26/cover.webp`,
    banner: `${BASE}/ea-sports-fc-26/banner.webp`,
    thumb: `${BASE}/ea-sports-fc-26/thumb.webp`,
  },
  'pubg-mobile': {
    cover: `${BASE}/pubg-mobile/cover.webp`,
    banner: `${BASE}/pubg-mobile/banner.webp`,
    thumb: `${BASE}/pubg-mobile/thumb.webp`,
  },
  'cod-mobile': {
    cover: `${BASE}/cod-mobile/cover.webp`,
    banner: `${BASE}/cod-mobile/banner.webp`,
    thumb: `${BASE}/cod-mobile/thumb.webp`,
  },
  'tekken-8': {
    cover: `${BASE}/tekken-8/cover.webp`,
    banner: `${BASE}/tekken-8/banner.webp`,
    thumb: `${BASE}/tekken-8/thumb.webp`,
  },
  valorant: {
    cover: `${BASE}/valorant/cover.webp`,
    banner: `${BASE}/valorant/banner.webp`,
    thumb: `${BASE}/valorant/thumb.webp`,
  },
  'league-of-legends': {
    cover: `${BASE}/league-of-legends/cover.webp`,
    banner: `${BASE}/league-of-legends/banner.webp`,
    thumb: `${BASE}/league-of-legends/thumb.webp`,
  },
  'rocket-league': {
    cover: `${BASE}/rocket-league/cover.webp`,
    banner: `${BASE}/rocket-league/banner.webp`,
    thumb: `${BASE}/rocket-league/thumb.webp`,
  },
  efootball: {
    cover: `${BASE}/efootball/cover.webp`,
    banner: `${BASE}/efootball/banner.webp`,
    thumb: `${BASE}/efootball/thumb.webp`,
  },
};

export function gameAsset(slug?: string | null): GameAsset | null {
  return slug ? ASSETS[slug] ?? null : null;
}

interface GameArtProps {
  slug?: string | null;
  name?: string;
  variant?: GameAssetVariant;
  alt?: string;
  className?: string;
  imgClassName?: string;
}

export function GameArt({ slug, name, variant = 'banner', alt, className = '', imgClassName = '' }: GameArtProps) {
  const asset = gameAsset(slug);
  const [failed, setFailed] = useState(false);
  const label = alt ?? name ?? 'Jeu vidéo';

  if (!asset || failed) {
    return (
      <div
        className={`relative overflow-hidden bg-gradient-to-br from-indigo-950/80 via-arena-bg to-arena-bg ${className}`}
        role="img" aria-label={label}
      >
        <div className="absolute -top-1/2 -right-1/4 w-3/4 aspect-square rounded-full bg-indigo-500/20 blur-3xl" aria-hidden="true" />
        <div className="absolute inset-0 flex items-center justify-center">
          <span className="font-display text-4xl font-extrabold text-white/15 select-none">
            {(name ?? '?').slice(0, 1).toUpperCase()}
          </span>
        </div>
      </div>
    );
  }

  return (
    <div className={`relative overflow-hidden bg-arena-bg ${className}`}>
      <img
        src={asset[variant]}
        alt={label}
        loading="lazy"
        decoding="async"
        onError={() => setFailed(true)}
        className={`w-full h-full object-cover ${imgClassName}`}
      />
    </div>
  );
}

export { ASSETS as GAME_ASSETS };
