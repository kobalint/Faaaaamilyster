import type {
  AppThemeId,
  GameSettings,
  GameState,
  StealTimerSeconds,
  Track,
  TurnTimerSeconds,
} from '../types/game';
import type { RoomMember } from '../multiplayer/protocol';
import { DEFAULT_STEAL_BANNER_TEXT, normalizeThemeId } from '../theme/themes';
import { isInvalidPlayerName, PLAYER_EMOJIS } from '../utils/playerIdentity';
import type { LocalSonosSpeaker } from './sonosLocal';

export interface SpotifyTokens {
  accessToken: string;
  refreshToken: string;
  expiresAt: number;
}

export interface PkceSession {
  verifier: string;
  state: string;
}

export type ConnectionMode = 'auto' | 'cloudflare' | 'p2p';
export type DevicePinMode = 'auto' | 'manual' | 'phone' | 'sonos-local';

export interface AppPrefs {
  sfxMuted: boolean;
  preferredDeviceId?: string;
  devicePinMode: DevicePinMode;
  selectedSonosSpeaker?: LocalSonosSpeaker;
  theme: AppThemeId;
  allowGuestCustomTheme: boolean;
  allowGuestThemeStealText: boolean;
  stealBannerText: string;
  keepPlayingOnReveal: boolean;
  turnTimerSeconds: TurnTimerSeconds;
  stealTimerSeconds: StealTimerSeconds;
  connectionMode: ConnectionMode;
  customCloudflareUrl?: string;
}

const KEYS = {
  CLIENT_ID: 'faaaaamilyster_spotify_client_id',
  TOKENS: 'faaaaamilyster_spotify_tokens',
  PKCE: 'faaaaamilyster_spotify_pkce',
  SAVED_GAME: 'faaaaamilyster_saved_game',
  YEAR_OVERRIDES: 'faaaaamilyster_year_overrides',
  PREFS: 'faaaaamilyster_prefs',
  MP_CLIENT_ID: 'faaaaamilyster_mp_client_id',
  MP_PROFILE: 'faaaaamilyster_mp_profile',
  MP_ROOM_SESSION: 'faaaaamilyster_mp_room_session',
  MP_HOST_SNAPSHOT: 'faaaaamilyster_mp_host_snapshot',
  SHARED_PLAYLIST_IDS: 'faaaaamilyster_shared_playlist_ids',
} as const;

function safeGet(key: string): string | null {
  try {
    if (typeof localStorage === 'undefined') return null;
    return localStorage.getItem(key);
  } catch {
    return null;
  }
}

function safeSet(key: string, value: string): void {
  try {
    if (typeof localStorage === 'undefined') return;
    localStorage.setItem(key, value);
  } catch {
    // Ignore storage quota errors
  }
}

function safeRemove(key: string): void {
  try {
    if (typeof localStorage === 'undefined') return;
    localStorage.removeItem(key);
  } catch {
    // Ignore
  }
}

export function getSpotifyClientId(): string {
  const stored = safeGet(KEYS.CLIENT_ID);
  if (stored && stored.trim().length > 0) return stored.trim();
  const envId =
    (import.meta as unknown as { env?: Record<string, string | undefined> })
      .env?.VITE_SPOTIFY_CLIENT_ID || '';
  return envId.trim();
}

export function setSpotifyClientId(clientId: string): void {
  const trimmed = clientId.trim();
  if (!trimmed) {
    safeRemove(KEYS.CLIENT_ID);
  } else {
    safeSet(KEYS.CLIENT_ID, trimmed);
  }
}

export function getSpotifyTokens(): SpotifyTokens | null {
  const raw = safeGet(KEYS.TOKENS);
  if (!raw) return null;
  try {
    const parsed = JSON.parse(raw) as SpotifyTokens;
    if (!parsed?.accessToken) return null;
    return parsed;
  } catch {
    return null;
  }
}

export function setSpotifyTokens(tokens: SpotifyTokens): void {
  safeSet(KEYS.TOKENS, JSON.stringify(tokens));
}

export function clearSpotifyTokens(): void {
  safeRemove(KEYS.TOKENS);
}

export function getPkceSession(): PkceSession | null {
  const raw = safeGet(KEYS.PKCE);
  if (!raw) return null;
  try {
    return JSON.parse(raw) as PkceSession;
  } catch {
    return null;
  }
}

export function setPkceSession(session: PkceSession): void {
  safeSet(KEYS.PKCE, JSON.stringify(session));
}

export function clearPkceSession(): void {
  safeRemove(KEYS.PKCE);
}

export function getSavedGameState(): GameState | null {
  const raw = safeGet(KEYS.SAVED_GAME);
  if (!raw) return null;
  try {
    const parsed = JSON.parse(raw) as GameState;
    if (!parsed || !Array.isArray(parsed.players)) return null;
    return parsed;
  } catch {
    return null;
  }
}

export function saveGameState(state: GameState | null): void {
  if (!state) {
    safeRemove(KEYS.SAVED_GAME);
  } else {
    safeSet(KEYS.SAVED_GAME, JSON.stringify(state));
  }
}

export function getYearOverrides(): Record<string, number> {
  const raw = safeGet(KEYS.YEAR_OVERRIDES);
  if (!raw) return {};
  try {
    const parsed = JSON.parse(raw) as Record<string, number>;
    return parsed && typeof parsed === 'object' ? parsed : {};
  } catch {
    return {};
  }
}

export function setYearOverride(trackId: string, year: number): Record<string, number> {
  const current = getYearOverrides();
  const next = { ...current, [trackId]: year };
  safeSet(KEYS.YEAR_OVERRIDES, JSON.stringify(next));
  return next;
}

export function removeYearOverride(trackId: string): Record<string, number> {
  const current = getYearOverrides();
  const next = { ...current };
  delete next[trackId];
  safeSet(KEYS.YEAR_OVERRIDES, JSON.stringify(next));
  return next;
}

const VALID_TURN_TIMERS = new Set<number>([0, 30, 45, 60]);
const VALID_STEAL_TIMERS = new Set<number>([0, 15, 25]);

function normalizeTurnTimer(v: unknown): TurnTimerSeconds {
  return typeof v === 'number' && VALID_TURN_TIMERS.has(v)
    ? (v as TurnTimerSeconds)
    : 0;
}

function normalizeStealTimer(v: unknown): StealTimerSeconds {
  return typeof v === 'number' && VALID_STEAL_TIMERS.has(v)
    ? (v as StealTimerSeconds)
    : 0;
}

const VALID_CONNECTION_MODES = new Set<string>(['auto', 'cloudflare', 'p2p']);

export function normalizeConnectionMode(v: unknown): ConnectionMode {
  return typeof v === 'string' && VALID_CONNECTION_MODES.has(v)
    ? (v as ConnectionMode)
    : 'auto';
}

export function getAppPrefs(): AppPrefs {
  const defaults: AppPrefs = {
    sfxMuted: false,
    devicePinMode: 'auto',
    theme: 'neon',
    allowGuestCustomTheme: false,
    allowGuestThemeStealText: false,
    stealBannerText: DEFAULT_STEAL_BANNER_TEXT,
    keepPlayingOnReveal: true,
    turnTimerSeconds: 0,
    stealTimerSeconds: 0,
    connectionMode: 'auto',
    customCloudflareUrl: undefined,
  };
  const raw = safeGet(KEYS.PREFS);
  if (!raw) {
    return defaults;
  }
  try {
    const parsed = JSON.parse(raw) as Partial<AppPrefs>;
    const customUrl =
      typeof parsed?.customCloudflareUrl === 'string' &&
      parsed.customCloudflareUrl.trim().length > 0
        ? parsed.customCloudflareUrl.trim()
        : undefined;
    // Migrate legacy auto-pinned preferredDeviceId to 'auto' so active Sonos/Connect speakers are followed
    const validSonos =
      parsed?.selectedSonosSpeaker &&
      typeof parsed.selectedSonosSpeaker === 'object' &&
      typeof parsed.selectedSonosSpeaker.ip === 'string' &&
      parsed.selectedSonosSpeaker.ip.trim().length > 0
        ? parsed.selectedSonosSpeaker
        : undefined;
    const devicePinMode: DevicePinMode =
      parsed?.devicePinMode === 'sonos-local' && validSonos
        ? 'sonos-local'
        : parsed?.devicePinMode === 'phone'
          ? 'phone'
          : parsed?.devicePinMode === 'manual'
            ? 'manual'
            : 'auto';
    return {
      sfxMuted: Boolean(parsed?.sfxMuted),
      preferredDeviceId:
        devicePinMode === 'manual' || devicePinMode === 'phone'
          ? parsed?.preferredDeviceId
          : undefined,
      devicePinMode,
      selectedSonosSpeaker: validSonos,
      theme: normalizeThemeId(parsed?.theme),
      allowGuestCustomTheme: Boolean(parsed?.allowGuestCustomTheme),
      allowGuestThemeStealText: Boolean(parsed?.allowGuestThemeStealText),
      stealBannerText:
        typeof parsed?.stealBannerText === 'string' &&
        parsed.stealBannerText.trim().length > 0
          ? parsed.stealBannerText.trim()
          : DEFAULT_STEAL_BANNER_TEXT,
      keepPlayingOnReveal:
        parsed?.keepPlayingOnReveal === undefined
          ? true
          : Boolean(parsed.keepPlayingOnReveal),
      turnTimerSeconds: normalizeTurnTimer(parsed?.turnTimerSeconds),
      stealTimerSeconds: normalizeStealTimer(parsed?.stealTimerSeconds),
      connectionMode: normalizeConnectionMode(parsed?.connectionMode),
      customCloudflareUrl: customUrl,
    };
  } catch {
    return defaults;
  }
}

export function updateAppPrefs(patch: Partial<AppPrefs>): AppPrefs {
  const next = { ...getAppPrefs(), ...patch };
  safeSet(KEYS.PREFS, JSON.stringify(next));
  return next;
}

export interface MultiplayerProfile {
  name: string;
  emoji: string;
  color: string;
}

export interface ActiveRoomSession {
  roomCode: string;
  role: 'host' | 'guest';
  updatedAt?: number;
}

export interface HostRoomSnapshot {
  roomCode: string;
  hostClientId: string;
  members: RoomMember[];
  settings: GameSettings;
  tracks: Track[];
  gameState: GameState | null;
  stealPassPlayerIds: string[];
  savedAt: number;
}

export function getOrCreateClientId(): string {
  const existing = safeGet(KEYS.MP_CLIENT_ID);
  if (existing && existing.trim().length > 0) return existing;
  const generated =
    typeof globalThis.crypto !== 'undefined' && globalThis.crypto.randomUUID
      ? globalThis.crypto.randomUUID()
      : `c-${Date.now()}-${Math.random().toString(36).slice(2, 9)}`;
  safeSet(KEYS.MP_CLIENT_ID, generated);
  return generated;
}

export function getSavedMultiplayerProfile(): MultiplayerProfile {
  const raw = safeGet(KEYS.MP_PROFILE);
  if (raw) {
    try {
      const parsed = JSON.parse(raw) as Partial<MultiplayerProfile>;
      if (parsed?.emoji && parsed?.color) {
        const cleanName =
          typeof parsed.name === 'string' && !isInvalidPlayerName(parsed.name)
            ? parsed.name.trim()
            : '';
        return {
          name: cleanName,
          emoji: parsed.emoji,
          color: parsed.color,
        };
      }
    } catch {
      // Fallback below
    }
  }
  const randomEmoji =
    PLAYER_EMOJIS[Math.floor(Math.random() * PLAYER_EMOJIS.length)] ?? '🎧';
  return { name: '', emoji: randomEmoji, color: '#FF2E93' };
}

export function saveMultiplayerProfile(profile: MultiplayerProfile): void {
  safeSet(KEYS.MP_PROFILE, JSON.stringify(profile));
}

export function getActiveRoomSession(): ActiveRoomSession | null {
  const raw = safeGet(KEYS.MP_ROOM_SESSION);
  if (!raw) return null;
  try {
    const parsed = JSON.parse(raw) as ActiveRoomSession;
    if (parsed?.roomCode && (parsed.role === 'host' || parsed.role === 'guest')) {
      return parsed;
    }
    return null;
  } catch {
    return null;
  }
}

export function saveActiveRoomSession(session: ActiveRoomSession | null): void {
  if (!session) {
    safeRemove(KEYS.MP_ROOM_SESSION);
  } else {
    safeSet(
      KEYS.MP_ROOM_SESSION,
      JSON.stringify({ ...session, updatedAt: Date.now() })
    );
  }
}

export function getSavedHostRoomSnapshot(): HostRoomSnapshot | null {
  const raw = safeGet(KEYS.MP_HOST_SNAPSHOT);
  if (!raw) return null;
  try {
    const parsed = JSON.parse(raw) as HostRoomSnapshot;
    if (!parsed?.roomCode || !Array.isArray(parsed.members)) return null;
    return parsed;
  } catch {
    return null;
  }
}

export function saveHostRoomSnapshot(snapshot: HostRoomSnapshot | null): void {
  if (!snapshot) {
    safeRemove(KEYS.MP_HOST_SNAPSHOT);
  } else {
    safeSet(KEYS.MP_HOST_SNAPSHOT, JSON.stringify(snapshot));
  }
}

export function getSavedSharedPlaylistIds(): string[] {
  const raw = safeGet(KEYS.SHARED_PLAYLIST_IDS);
  if (!raw) return [];
  try {
    const parsed = JSON.parse(raw) as unknown;
    if (!Array.isArray(parsed)) return [];
    return parsed.filter((id): id is string => typeof id === 'string' && id.trim().length > 0);
  } catch {
    return [];
  }
}

export function saveSharedPlaylistId(playlistId: string): string[] {
  const trimmed = playlistId.trim();
  const current = getSavedSharedPlaylistIds();
  if (!trimmed) return current;
  const next = Array.from(new Set([trimmed, ...current])).slice(0, 30);
  safeSet(KEYS.SHARED_PLAYLIST_IDS, JSON.stringify(next));
  return next;
}
