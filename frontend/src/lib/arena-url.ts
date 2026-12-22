const arenaBaseUrl =
  process.env.NEXT_PUBLIC_ARTIST_ARENA_LIVE_URL || 'http://localhost:3002';

export const arenaBattlesUrl = `${arenaBaseUrl.replace(/\/+$/, '')}/battles`;
