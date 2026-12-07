import type { PlaylistSummary, SpotifyUser, Track } from '../types/game';
import { getValidAccessToken, refreshAccessToken, SpotifyAuthError } from './spotifyAuth';

export class SpotifyApiError extends Error {
  status: number;

  constructor(status: number, message: string) {
    super(message);
    this.name = 'SpotifyApiError';
    this.status = status;
  }
}

export async function spotifyFetch<T>(
  pathOrUrl: string,
  options: RequestInit = {},
  retryOn401 = true
): Promise<T> {
  const token = await getValidAccessToken();
  const url = pathOrUrl.startsWith('https://')
    ? pathOrUrl
    : `https://api.spotify.com/v1${pathOrUrl}`;

  const response = await fetch(url, {
    ...options,
    headers: {
      Authorization: `Bearer ${token}`,
      ...(options.body ? { 'Content-Type': 'application/json' } : {}),
      ...options.headers,
    },
  });

  if (response.status === 401 && retryOn401) {
    await refreshAccessToken();
    return spotifyFetch<T>(pathOrUrl, options, false);
  }

  if (response.status === 204) {
    return undefined as T;
  }

  const text = await response.text();
  let json: Record<string, unknown> | null = null;
  try {
    json = text ? (JSON.parse(text) as Record<string, unknown>) : null;
  } catch {
    json = null;
  }

  if (!response.ok) {
    const apiMessage =
      (json?.error as { message?: string } | undefined)?.message ||
      response.statusText ||
      'Spotify API hiba';

    if (response.status === 401) {
      throw new SpotifyAuthError('A Spotify belépés lejárt. Jelentkezz be újra!');
    }
    if (response.status === 403) {
      throw new SpotifyApiError(
        403,
        `Nincs jogosultság (${apiMessage}). Ellenőrizd a Spotify Developer Dashboard User Management listáját és a Premium előfizetést!`
      );
    }
    if (response.status === 429) {
      throw new SpotifyApiError(
        429,
        'Túl sok kérés ment a Spotify felé — várj pár másodpercet!'
      );
    }
    throw new SpotifyApiError(response.status, apiMessage);
  }

  return json as T;
}

export function extractPlaylistId(input: string): string | null {
  const trimmed = input.trim();
  if (!trimmed) return null;

  const uriMatch = trimmed.match(/^spotify:playlist:([a-zA-Z0-9]+)$/);
  if (uriMatch) return uriMatch[1];

  const urlMatch = trimmed.match(/open\.spotify\.com\/playlist\/([a-zA-Z0-9]+)/);
  if (urlMatch) return urlMatch[1];

  if (/^[a-zA-Z0-9]{15,32}$/.test(trimmed)) {
    return trimmed;
  }

  return null;
}

export function parseReleaseYear(releaseDate?: string): number | null {
  if (!releaseDate) return null;
  const match = releaseDate.match(/^(\d{4})/);
  if (!match) return null;
  const year = Number.parseInt(match[1], 10);
  if (Number.isNaN(year) || year < 1900 || year > 2100) return null;
  return year;
}

interface RawSpotifyImage {
  url?: string;
}

interface RawSpotifyArtist {
  name?: string;
}

interface RawSpotifyAlbum {
  name?: string;
  release_date?: string;
  images?: RawSpotifyImage[];
}

interface RawSpotifyTrack {
  id?: string;
  uri?: string;
  name?: string;
  type?: string;
  duration_ms?: number;
  is_local?: boolean;
  artists?: RawSpotifyArtist[];
  album?: RawSpotifyAlbum;
}

export interface RawPlaylistEntry {
  is_local?: boolean;
  item?: RawSpotifyTrack | null;
  track?: RawSpotifyTrack | null;
}

export function parsePlaylistItemToTrack(
  entry: RawPlaylistEntry | null | undefined,
  yearOverrides: Record<string, number> = {}
): Track | null {
  if (!entry || entry.is_local) return null;
  // Feb 2026 Spotify API uses `entry.item`; legacy schema uses `entry.track`
  const raw = entry.item ?? entry.track;
  if (!raw || raw.is_local) return null;
  if (raw.type && raw.type !== 'track') return null;
  if (!raw.id || !raw.uri || !raw.name) return null;

  const originalYear = parseReleaseYear(raw.album?.release_date);
  if (originalYear === null) return null;

  const artists = (raw.artists || [])
    .map((a) => a.name)
    .filter(Boolean)
    .join(', ');

  const override = yearOverrides[raw.id];
  const year = typeof override === 'number' && override >= 1900 && override <= 2100
    ? override
    : originalYear;

  return {
    id: raw.id,
    uri: raw.uri,
    title: raw.name,
    artists: artists || 'Ismeretlen előadó',
    albumName: raw.album?.name || '',
    albumArtUrl: raw.album?.images?.[0]?.url,
    releaseDate: raw.album?.release_date || String(originalYear),
    year,
    originalYear,
    durationMs: raw.duration_ms || 180000,
    isDemo: false,
  };
}

export async function fetchCurrentUser(): Promise<SpotifyUser> {
  const data = await spotifyFetch<{
    id: string;
    display_name?: string;
    product?: string;
    images?: RawSpotifyImage[];
  }>('/me');

  return {
    id: data.id,
    display_name: data.display_name || data.id,
    product: data.product,
    imageUrl: data.images?.[0]?.url,
  };
}

interface RawPlaylistItem {
  id: string;
  name: string;
  collaborative?: boolean;
  images?: RawSpotifyImage[];
  owner?: { id?: string; display_name?: string };
  items?: { total?: number };
  tracks?: { total?: number };
}

export async function fetchUserPlaylists(
  currentUserId: string
): Promise<PlaylistSummary[]> {
  const playlists: PlaylistSummary[] = [];
  let nextUrl: string | null = '/me/playlists?limit=50';

  while (nextUrl && playlists.length < 200) {
    const page: {
      items?: RawPlaylistItem[];
      next?: string | null;
    } = await spotifyFetch(nextUrl);

    for (const p of page.items || []) {
      if (!p?.id) continue;
      const ownerId = p.owner?.id || '';
      playlists.push({
        id: p.id,
        name: p.name || 'Névtelen lista',
        imageUrl: p.images?.[0]?.url,
        trackCount: p.items?.total ?? p.tracks?.total ?? 0,
        ownerId,
        ownerName: p.owner?.display_name || ownerId || 'Spotify',
        isOwnedOrCollaborative:
          ownerId === currentUserId || Boolean(p.collaborative),
        collaborative: Boolean(p.collaborative),
      });
    }

    nextUrl = page.next || null;
  }

  return playlists;
}

export async function fetchPlaylistSummaryById(
  playlistId: string,
  currentUserId: string
): Promise<PlaylistSummary> {
  const p = await spotifyFetch<RawPlaylistItem>(`/playlists/${playlistId}`);
  const ownerId = p.owner?.id || '';
  return {
    id: p.id,
    name: p.name || 'Lejátszási lista',
    imageUrl: p.images?.[0]?.url,
    trackCount: p.items?.total ?? p.tracks?.total ?? 0,
    ownerId,
    ownerName: p.owner?.display_name || ownerId || 'Spotify',
    isOwnedOrCollaborative: ownerId === currentUserId || Boolean(p.collaborative),
    collaborative: Boolean(p.collaborative),
  };
}

export async function fetchPlaylistTracks(
  playlistId: string,
  yearOverrides: Record<string, number> = {}
): Promise<Track[]> {
  const tracks: Track[] = [];
  let nextUrl: string | null = `/playlists/${playlistId}/items?limit=100`;
  let triedLegacy = false;

  while (nextUrl && tracks.length < 500) {
    let page: { items?: RawPlaylistEntry[]; next?: string | null };
    try {
      page = await spotifyFetch(nextUrl);
    } catch (err) {
      if (
        !triedLegacy &&
        err instanceof SpotifyApiError &&
        (err.status === 404 || err.status === 400)
      ) {
        triedLegacy = true;
        nextUrl = `/playlists/${playlistId}/tracks?limit=100`;
        continue;
      }
      throw err;
    }

    for (const entry of page.items || []) {
      const parsed = parsePlaylistItemToTrack(entry, yearOverrides);
      if (parsed) tracks.push(parsed);
    }

    nextUrl = page.next || null;
  }

  return tracks;
}

function normalizeTextPart(raw: string): string {
  return raw
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}

function cleanTrackTitle(title: string): string {
  return title
    .replace(
      /\s*[\(\[](?:[^)\]]*(?:remaster(?:ed)?|deluxe|expanded|anniversary|radio edit|single version|album version|explicit|clean|live|mono|stereo|acoustic|bonus track|version|edit|feat\.?|ft\.?)[^)\]]*)[\)\]]/gi,
      ''
    )
    .replace(
      /\s*-\s*(?:\d{4}\s*)?(?:remaster(?:ed)?|deluxe(?:\s+edition)?|radio edit|single version|album version|live(?:\s+version)?|mono|stereo|acoustic(?:\s+version)?).*$/i,
      ''
    )
    .trim();
}

export function normalizeTrackSignature(title: string, artists: string): string {
  const cleanedTitle = normalizeTextPart(cleanTrackTitle(title));
  if (!cleanedTitle) return '';
  const primaryArtistRaw = artists.split(/,|\bfeat\.?\b|\bft\.?\b|&/i)[0] || artists;
  const normalizedArtist = normalizeTextPart(primaryArtistRaw);
  return `${cleanedTitle}::${normalizedArtist}`;
}

export function deduplicateTracks(tracks: Track[]): {
  tracks: Track[];
  duplicatesRemoved: number;
} {
  const byId = new Map<string, number>();
  const bySignature = new Map<string, number>();
  const result: Track[] = [];
  let duplicatesRemoved = 0;

  for (const track of tracks) {
    const sig = normalizeTrackSignature(track.title, track.artists);
    const existingIdxById = byId.get(track.id);
    const existingIdxBySig = sig ? bySignature.get(sig) : undefined;
    const existingIdx =
      existingIdxById !== undefined ? existingIdxById : existingIdxBySig;

    if (existingIdx !== undefined) {
      duplicatesRemoved += 1;
      const existing = result[existingIdx];
      // Prefer the older release year when duplicates appear across playlists/editions
      if (track.year < existing.year) {
        result[existingIdx] = track;
        byId.set(track.id, existingIdx);
        if (sig) bySignature.set(sig, existingIdx);
      }
      continue;
    }

    const idx = result.length;
    result.push(track);
    byId.set(track.id, idx);
    if (sig) bySignature.set(sig, idx);
  }

  return { tracks: result, duplicatesRemoved };
}

export interface PlaylistMixResult {
  tracks: Track[];
  duplicatesRemoved: number;
  emptyPlaylistIds: string[];
  failedPlaylists: Array<{ id: string; reason: string }>;
}

export async function fetchTracksForPlaylists(
  playlistIds: string[],
  yearOverrides: Record<string, number> = {}
): Promise<PlaylistMixResult> {
  const collected: Track[] = [];
  const emptyPlaylistIds: string[] = [];
  const failedPlaylists: Array<{ id: string; reason: string }> = [];

  for (const pid of playlistIds) {
    try {
      const listTracks = await fetchPlaylistTracks(pid, yearOverrides);
      if (listTracks.length === 0) {
        emptyPlaylistIds.push(pid);
      }
      collected.push(...listTracks);
    } catch (err) {
      failedPlaylists.push({
        id: pid,
        reason: err instanceof Error ? err.message : 'Ismeretlen hiba',
      });
    }
  }

  const { tracks, duplicatesRemoved } = deduplicateTracks(collected);
  return {
    tracks,
    duplicatesRemoved,
    emptyPlaylistIds,
    failedPlaylists,
  };
}

export async function mergeUserAndSavedPlaylists(
  userId: string,
  savedSharedIds: string[]
): Promise<PlaylistSummary[]> {
  const own = await fetchUserPlaylists(userId);
  const existingIds = new Set(own.map((p) => p.id));
  const extra: PlaylistSummary[] = [];

  for (const pid of savedSharedIds) {
    if (existingIds.has(pid)) continue;
    try {
      const summary = await fetchPlaylistSummaryById(pid, userId);
      extra.push(summary);
      existingIds.add(pid);
    } catch {
      // Ignore deleted or no-longer-accessible saved shared playlists
    }
  }

  return [...extra, ...own];
}

export function formatPlaylistFailureWarning(
  res: PlaylistMixResult
): string | null {
  if (res.failedPlaylists.length === 0 && res.emptyPlaylistIds.length === 0) {
    return null;
  }
  return 'Egy vagy több külső lista nem érhető el a Spotify 2026-os korlátozása miatt. Tipp: kérd meg a lista készítőjét, hogy kapcsolja be a „Közös lista / Invite collaborators” opciót!';
}
