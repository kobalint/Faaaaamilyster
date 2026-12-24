import type { SpotifyDevice } from '../types/game';
import { spotifyFetch } from './spotifyApi';

export async function getDevices(): Promise<SpotifyDevice[]> {
  const data = await spotifyFetch<{ devices?: SpotifyDevice[] }>(
    '/me/player/devices'
  );
  return data?.devices || [];
}

export async function getActivePlaybackDevice(): Promise<SpotifyDevice | null> {
  try {
    const data = await spotifyFetch<{ device?: SpotifyDevice }>('/me/player');
    return data?.device?.id ? data.device : null;
  } catch {
    return null;
  }
}

/**
 * Merges GET /me/player/devices with GET /me/player's active device so
 * Spotify Connect speakers (e.g., Sonos) appear even if omitted from /devices.
 */
export async function getAllKnownDevices(): Promise<SpotifyDevice[]> {
  const [listRes, activeRes] = await Promise.allSettled([
    getDevices(),
    getActivePlaybackDevice(),
  ]);

  const map = new Map<string, SpotifyDevice>();
  if (listRes.status === 'fulfilled') {
    for (const dev of listRes.value) {
      if (dev?.id) map.set(dev.id, dev);
    }
  }
  if (activeRes.status === 'fulfilled' && activeRes.value?.id) {
    const active = activeRes.value;
    const prev = map.get(active.id);
    map.set(active.id, {
      ...prev,
      ...active,
      is_active: true,
    });
  }

  return Array.from(map.values()).sort(
    (a, b) => Number(b.is_active) - Number(a.is_active)
  );
}

export async function getPlaybackPositionMs(): Promise<number | null> {
  try {
    const data = await spotifyFetch<{ progress_ms?: number }>('/me/player');
    return typeof data?.progress_ms === 'number' ? data.progress_ms : null;
  } catch {
    return null;
  }
}

export async function transferPlayback(
  deviceId: string,
  play = false
): Promise<void> {
  await spotifyFetch<void>('/me/player', {
    method: 'PUT',
    body: JSON.stringify({
      device_ids: [deviceId],
      play,
    }),
  });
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

function isRestrictedDeviceError(err: unknown): boolean {
  if (!(err instanceof Error)) return false;
  const msg = err.message.toLowerCase();
  return (
    msg.includes('403') ||
    msg.includes('restricted') ||
    msg.includes('restriction')
  );
}

function devicePriority(device: SpotifyDevice): number {
  const t = (device.type || '').toLowerCase();
  if (device.is_active) return 0;
  if (
    t.includes('speaker') ||
    t.includes('castaudio') ||
    t.includes('avr') ||
    t.includes('tv')
  ) {
    return 1;
  }
  if (t.includes('computer')) return 2;
  if (t.includes('smartphone')) return 3;
  return 4;
}

/**
 * Finds the best available Spotify Connect device WITHOUT persisting it
 * to localStorage, preventing fallback phones from hijacking Sonos playback.
 */
export async function findBestAvailableDevice(
  excludeDeviceId?: string
): Promise<SpotifyDevice | null> {
  try {
    const all = (await getAllKnownDevices()).filter((d) => Boolean(d.id));
    if (all.length === 0) return null;

    const unrestricted = all.filter((d) => !d.is_restricted);
    const pool = unrestricted.length > 0 ? unrestricted : all;
    const candidates = pool.filter((d) => d.id !== excludeDeviceId);
    const finalPool = candidates.length > 0 ? candidates : pool;

    finalPool.sort((a, b) => devicePriority(a) - devicePriority(b));
    return finalPool[0] ?? null;
  } catch {
    return null;
  }
}

function delay(ms: number): Promise<void> {
  return new Promise((resolve) => {
    setTimeout(resolve, ms);
  });
}

function formatRestrictedError(): Error {
  return new Error(
    'A hangszóró korlátozott módban van — a Spotify appban (Spotify Connecttel) válaszd ki a Sonost, ne a Sonos appból indítsd!'
  );
}

export async function playTrack(
  uri: string,
  deviceId?: string,
  positionMs = 0
): Promise<void> {
  const safePos = Math.max(0, Math.floor(positionMs));

  const sendPlay = async (targetDeviceId?: string, includePosition = true) => {
    const query = targetDeviceId
      ? `?device_id=${encodeURIComponent(targetDeviceId)}`
      : '';
    const body: { uris: string[]; position_ms?: number } = { uris: [uri] };
    if (includePosition && safePos > 0) {
      body.position_ms = safePos;
    }
    await spotifyFetch<void>(`/me/player/play${query}`, {
      method: 'PUT',
      body: JSON.stringify(body),
    });
  };

  const tryPlayWithSonosSeekFallback = async (targetDeviceId?: string) => {
    try {
      await sendPlay(targetDeviceId, true);
    } catch (err) {
      if (isRestrictedDeviceError(err)) throw formatRestrictedError();
      if (safePos > 0 && !isNoActiveDeviceError(err)) {
        // Some Sonos/Connect firmware rejects position_ms in initial PUT /play
        await sendPlay(targetDeviceId, false);
        setTimeout(() => {
          seekPlayback(safePos, targetDeviceId).catch(() => undefined);
        }, 600);
        return;
      }
      throw err;
    }
  };

  // Manual pinned device mode
  if (deviceId) {
    try {
      await tryPlayWithSonosSeekFallback(deviceId);
      return;
    } catch (err) {
      if (isRestrictedDeviceError(err)) throw formatRestrictedError();
      if (!isNoActiveDeviceError(err)) throw err;
      // Wake/transfer to pinned speaker once before falling back
      try {
        await transferPlayback(deviceId, false);
        await delay(350);
        await tryPlayWithSonosSeekFallback(deviceId);
        return;
      } catch (transferErr) {
        if (isRestrictedDeviceError(transferErr)) throw formatRestrictedError();
        const fallback = await findBestAvailableDevice(deviceId);
        if (!fallback?.id) throw err;
        await tryPlayWithSonosSeekFallback(fallback.id);
        return;
      }
    }
  }

  // Auto mode (recommended for Sonos/Spotify Connect): omit device_id so active speaker stays active
  try {
    await tryPlayWithSonosSeekFallback(undefined);
  } catch (err) {
    if (isRestrictedDeviceError(err)) throw formatRestrictedError();
    if (!isNoActiveDeviceError(err)) throw err;

    const fallback = await findBestAvailableDevice();
    if (!fallback?.id) throw err;

    if (!fallback.is_active) {
      await transferPlayback(fallback.id, false).catch(() => undefined);
      await delay(300);
    }
    await tryPlayWithSonosSeekFallback(fallback.id);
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
    if (isRestrictedDeviceError(err)) throw formatRestrictedError();
    if (!isNoActiveDeviceError(err)) throw err;
    const fallback = await findBestAvailableDevice(deviceId);
    if (!fallback?.id) throw err;
    if (!fallback.is_active) {
      await transferPlayback(fallback.id, false).catch(() => undefined);
      await delay(250);
    }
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
