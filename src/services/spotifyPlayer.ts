import type { SpotifyDevice } from '../types/game';
import { spotifyFetch } from './spotifyApi';

export async function getDevices(): Promise<SpotifyDevice[]> {
  const data = await spotifyFetch<{ devices?: SpotifyDevice[] }>('/me/player/devices');
  return data?.devices || [];
}

export async function getPlaybackPositionMs(): Promise<number | null> {
  try {
    const data = await spotifyFetch<{ progress_ms?: number }>('/me/player');
    return typeof data?.progress_ms === 'number' ? data.progress_ms : null;
  } catch {
    return null;
  }
}

export async function playTrack(
  uri: string,
  deviceId?: string,
  positionMs = 0
): Promise<void> {
  const query = deviceId ? `?device_id=${encodeURIComponent(deviceId)}` : '';
  await spotifyFetch<void>(`/me/player/play${query}`, {
    method: 'PUT',
    body: JSON.stringify({
      uris: [uri],
      position_ms: Math.max(0, Math.floor(positionMs)),
    }),
  });
}

export async function resumePlayback(deviceId?: string): Promise<void> {
  const query = deviceId ? `?device_id=${encodeURIComponent(deviceId)}` : '';
  await spotifyFetch<void>(`/me/player/play${query}`, {
    method: 'PUT',
  });
}

export async function pausePlayback(deviceId?: string): Promise<void> {
  const query = deviceId ? `?device_id=${encodeURIComponent(deviceId)}` : '';
  await spotifyFetch<void>(`/me/player/pause${query}`, {
    method: 'PUT',
  });
}

export async function seekPlayback(
  positionMs: number,
  deviceId?: string
): Promise<void> {
  const params = new URLSearchParams({
    position_ms: String(Math.max(0, Math.floor(positionMs))),
  });
  if (deviceId) {
    params.set('device_id', deviceId);
  }
  await spotifyFetch<void>(`/me/player/seek?${params.toString()}`, {
    method: 'PUT',
  });
}

export function openSpotifyAppDeepLink(): void {
  window.location.href = 'spotify:';
}
