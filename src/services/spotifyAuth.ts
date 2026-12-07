import { Capacitor } from '@capacitor/core';
import { App } from '@capacitor/app';
import { Browser } from '@capacitor/browser';
import { generateCodeChallenge, generateRandomString } from '../utils/pkce';
import {
  clearPkceSession,
  clearSpotifyTokens,
  getPkceSession,
  getSpotifyClientId,
  getSpotifyTokens,
  setPkceSession,
  setSpotifyTokens,
  type SpotifyTokens,
} from './storage';

export const NATIVE_REDIRECT_URI = 'faaaaamilyster://callback';

export const SPOTIFY_SCOPES = [
  'user-read-private',
  'playlist-read-private',
  'playlist-read-collaborative',
  'user-read-playback-state',
  'user-modify-playback-state',
  'user-read-currently-playing',
].join(' ');

export class SpotifyAuthError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'SpotifyAuthError';
  }
}

export function getRedirectUri(): string {
  if (Capacitor.isNativePlatform()) {
    return NATIVE_REDIRECT_URI;
  }
  const rawBase = import.meta.env.BASE_URL || '/';
  const normalizedBase = rawBase.endsWith('/') ? rawBase : `${rawBase}/`;
  return `${window.location.origin}${normalizedBase}`;
}

export function isSpotifyAuthenticated(): boolean {
  const tokens = getSpotifyTokens();
  return Boolean(tokens?.accessToken && tokens?.refreshToken);
}

export async function startSpotifyLogin(
  clientIdInput?: string,
  showDialog = true
): Promise<void> {
  const clientId = (clientIdInput ?? getSpotifyClientId()).trim();
  if (!clientId) {
    throw new SpotifyAuthError('Add meg a Spotify Client ID-t a csatlakozáshoz!');
  }

  const verifier = generateRandomString(64);
  const state = generateRandomString(24);
  const challenge = await generateCodeChallenge(verifier);
  const redirectUri = getRedirectUri();

  setPkceSession({ verifier, state });

  const params = new URLSearchParams({
    client_id: clientId,
    response_type: 'code',
    redirect_uri: redirectUri,
    code_challenge_method: 'S256',
    code_challenge: challenge,
    scope: SPOTIFY_SCOPES,
    state,
  });

  if (showDialog) {
    params.set('show_dialog', 'true');
  }

  const authUrl = `https://accounts.spotify.com/authorize?${params.toString()}`;

  if (Capacitor.isNativePlatform()) {
    await Browser.open({ url: authUrl });
  } else {
    window.location.assign(authUrl);
  }
}

export async function handleAuthCallbackUrl(
  urlString: string
): Promise<SpotifyTokens> {
  const parsed = new URL(urlString);
  const error = parsed.searchParams.get('error');
  if (error) {
    clearPkceSession();
    if (Capacitor.isNativePlatform()) {
      Browser.close().catch(() => undefined);
    }
    throw new SpotifyAuthError(
      error === 'access_denied'
        ? 'Megszakítottad a Spotify bejelentkezést.'
        : `Spotify hiba: ${error}`
    );
  }

  const code = parsed.searchParams.get('code');
  const returnedState = parsed.searchParams.get('state');
  const pkce = getPkceSession();
  const clientId = getSpotifyClientId();

  if (!code || !pkce) {
    throw new SpotifyAuthError('Hiányzó vagy lejárt bejelentkezési munkamenet.');
  }

  if (pkce.state && returnedState !== pkce.state) {
    clearPkceSession();
    throw new SpotifyAuthError('Biztonsági ellenőrzési hiba (state eltérés). Próbáld újra!');
  }

  if (!clientId) {
    throw new SpotifyAuthError('Hiányzik a Spotify Client ID.');
  }

  const body = new URLSearchParams({
    client_id: clientId,
    grant_type: 'authorization_code',
    code,
    redirect_uri: getRedirectUri(),
    code_verifier: pkce.verifier,
  });

  const response = await fetch('https://accounts.spotify.com/api/token', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/x-www-form-urlencoded',
    },
    body: body.toString(),
  });

  const data = await response.json();
  clearPkceSession();

  if (Capacitor.isNativePlatform()) {
    Browser.close().catch(() => undefined);
  }

  if (!response.ok || !data.access_token) {
    throw new SpotifyAuthError(
      data.error_description || data.error || 'Sikertelen Spotify token lekérés.'
    );
  }

  const tokens: SpotifyTokens = {
    accessToken: data.access_token,
    refreshToken: data.refresh_token || '',
    expiresAt: Date.now() + Number(data.expires_in || 3600) * 1000,
  };
  setSpotifyTokens(tokens);
  return tokens;
}

let refreshPromise: Promise<string> | null = null;

export async function refreshAccessToken(): Promise<string> {
  if (refreshPromise) return refreshPromise;

  refreshPromise = (async () => {
    const existing = getSpotifyTokens();
    const clientId = getSpotifyClientId();
    if (!existing?.refreshToken || !clientId) {
      clearSpotifyTokens();
      throw new SpotifyAuthError('A Spotify munkamenet lejárt. Jelentkezz be újra!');
    }

    const body = new URLSearchParams({
      grant_type: 'refresh_token',
      refresh_token: existing.refreshToken,
      client_id: clientId,
    });

    const response = await fetch('https://accounts.spotify.com/api/token', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/x-www-form-urlencoded',
      },
      body: body.toString(),
    });

    const data = await response.json();
    if (!response.ok || !data.access_token) {
      clearSpotifyTokens();
      throw new SpotifyAuthError('A Spotify hitelesítés lejárt. Jelentkezz be újra!');
    }

    const nextTokens: SpotifyTokens = {
      accessToken: data.access_token,
      refreshToken: data.refresh_token || existing.refreshToken,
      expiresAt: Date.now() + Number(data.expires_in || 3600) * 1000,
    };
    setSpotifyTokens(nextTokens);
    return nextTokens.accessToken;
  })();

  try {
    return await refreshPromise;
  } finally {
    refreshPromise = null;
  }
}

export async function getValidAccessToken(): Promise<string> {
  const existing = getSpotifyTokens();
  if (!existing) {
    throw new SpotifyAuthError('Nincs bejelentkezett Spotify fiók.');
  }
  if (Date.now() < existing.expiresAt - 60_000) {
    return existing.accessToken;
  }
  return refreshAccessToken();
}

export function logoutSpotify(): void {
  clearSpotifyTokens();
  clearPkceSession();
}

export function subscribeNativeAuthCallback(
  onSuccess: () => void,
  onError: (msg: string) => void
): () => void {
  if (!Capacitor.isNativePlatform()) return () => undefined;

  let removed = false;
  let handle: { remove: () => Promise<void> } | null = null;

  App.addListener('appUrlOpen', async (event) => {
    if (!event.url || !event.url.startsWith(NATIVE_REDIRECT_URI)) return;
    try {
      await handleAuthCallbackUrl(event.url);
      onSuccess();
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Spotify bejelentkezési hiba.');
    }
  }).then((listener) => {
    if (removed) {
      listener.remove().catch(() => undefined);
    } else {
      handle = listener;
    }
  });

  return () => {
    removed = true;
    handle?.remove().catch(() => undefined);
  };
}
