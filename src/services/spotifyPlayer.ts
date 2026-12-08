import type { SpotifyDevice } from '../types/game';
import { spotifyFetch } from './spotifyApi';
import { updateAppPrefs } from './storage';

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

function isNoActiveDeviceError(err: unknown): boolean {
  if (!(err instanceof Error)) return false;
  const msg = err.message.toLowerCase();
  return (
    msg.includes('404') ||
    msg.includes('no active device') ||
    msg.includes('device not found') ||
    msg.includes('nincs aktív')
  );
}

/**
 * Looks up available Spotify Connect devices and returns the best active
 * or smartphone fallback device, persisting it as preferredDeviceId.
 */
export async function findBestAvailableDevice(
  excludeDeviceId?: string
): Promise<SpotifyDevice | null> {
  try {
    const devices = (await getDevices()).filter((d) => Boolean(d.id));
    if (devices.length === 0) return null;

    const chosen =
      devices.find((d) => d.is_active && d.id !== excludeDeviceId) ||
      devices.find(
        (d) =>
          d.type.toLowerCase().includes('smartphone') && d.id !== excludeDeviceId
      ) ||
      devices.find((d) => d.id !== excludeDeviceId) ||
      devices[0];

    if (chosen?.id) {
      updateAppPrefs({ preferredDeviceId: chosen.id });
    }
    return chosen ?? null;
  } catch {
    return null;
  }
}

export async function playTrack(
  uri: string,
  deviceId?: string,
  positionMs = 0
): Promise<void> {
  const sendPlay = async (targetDeviceId?: string) => {
    const query = targetDeviceId
      ? `?device_id=${encodeURIComponent(targetDeviceId)}`
      : '';
    await spotifyFetch<void>(`/me/player/play${query}`, {
      method: 'PUT',
      body: JSON.stringify({
        uris: [uri],
        position_ms: Math.max(0, Math.floor(positionMs)),
      }),
    });
  };

  try {
    await sendPlay(deviceId);
  } catch (err) {
    if (!isNoActiveDeviceError(err)) throw err;
    const fallback = await findBestAvailableDevice(deviceId);
    if (!fallback?.id) throw err;
    await sendPlay(fallback.id);
  }
}

export async function resumePlayback(deviceId?: string): Promise<void> {
  const sendResume = async (targetDeviceId?: string) => {
    const query = targetDeviceId
      ? `?device_id=${encodeURIComponent(targetDeviceId)}`
      : '';
    await spotifyFetch<void>(`/me/player/play${query}`, {
      method: 'PUT',
    });
  };

  try {
    await sendResume(deviceId);
  } catch (err) {
    if (!isNoActiveDeviceError(err)) throw err;
    const fallback = await findBestAvailableDevice(deviceId);
    if (!fallback?.id) throw err;
    await sendResume(fallback.id);
  }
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
