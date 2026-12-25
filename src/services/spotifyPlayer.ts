import type { SpotifyDevice } from '../types/game';
import {
  launchPhoneSpotifyForWake,
  wakePhoneSpotifyBackground,
} from './phoneSpotify';
import {
  getSonosPositionMs,
  isIOSDevice,
  isNativeAndroid,
  pauseSonos,
  playSpotifyTrackOnSonos,
  resumeSonos,
  seekSonos,
  type LocalSonosSpeaker,
} from './sonosLocal';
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

export async function getPlaybackPositionMs(
  sonosSpeaker?: LocalSonosSpeaker | null
): Promise<number | null> {
  if (sonosSpeaker && isNativeAndroid()) {
    return getSonosPositionMs(sonosSpeaker);
  }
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

/**
 * Finds an unrestricted Smartphone or Tablet Spotify Connect device for the
 * dedicated "Saját telefon" playback mode (never returns Sonos/speakers).
 */
export async function findPhoneDevice(
  preferredDeviceId?: string
): Promise<SpotifyDevice | null> {
  const all = await getAllKnownDevices();
  const candidates = all.filter((d) => {
    if (!d.id || d.is_restricted) return false;
    const t = (d.type || '').toLowerCase();
    return t.includes('smartphone') || t.includes('tablet');
  });
  if (candidates.length === 0) return null;

  if (preferredDeviceId) {
    const exact = candidates.find((d) => d.id === preferredDeviceId);
    if (exact) return exact;
  }

  candidates.sort((a, b) => {
    const rank = (d: SpotifyDevice) =>
      (d.type || '').toLowerCase().includes('smartphone') ? 0 : 1;
    const rDiff = rank(a) - rank(b);
    if (rDiff !== 0) return rDiff;
    return Number(b.is_active) - Number(a.is_active);
  });

  return candidates[0] ?? null;
}

export type PhoneActivationResult =
  | { status: 'ready'; device: SpotifyDevice }
  | { status: 'launched' }
  | { status: 'unavailable'; reason: string };

/**
 * 1-tap helper for "📱 Saját telefon (Spotify)":
 * 1) Transfers playback if phone is already awake in Spotify Connect.
 * 2) On native Android APK, silently wakes Spotify in the background via media
 *    keys and polls up to ~2.4s before resorting to a cold launch.
 * 3) Optionally cold-launches Spotify to wake Connect when completely killed.
 */
export async function activateThisPhonePlayback(opts?: {
  preferredDeviceId?: string;
  allowColdLaunch?: boolean;
}): Promise<PhoneActivationResult> {
  const preferredId = opts?.preferredDeviceId;
  const allowColdLaunch = opts?.allowColdLaunch ?? true;

  const existing = await findPhoneDevice(preferredId).catch(() => null);
  if (existing) {
    await transferPlayback(existing.id, false);
    return { status: 'ready', device: { ...existing, is_active: true } };
  }

  if (isNativeAndroid()) {
    const attempted = await wakePhoneSpotifyBackground();
    if (attempted) {
      for (let i = 0; i < 6; i += 1) {
        await delay(400);
        const woke = await findPhoneDevice(preferredId).catch(() => null);
        if (woke) {
          await transferPlayback(woke.id, false);
          return { status: 'ready', device: { ...woke, is_active: true } };
        }
      }
    }
  }

  if (allowColdLaunch) {
    const launched = await launchPhoneSpotifyForWake();
    if (launched) {
      return { status: 'launched' };
    }
  }

  return {
    status: 'unavailable',
    reason:
      'Nem látszik ébren lévő telefon a Spotifyban — nyisd meg egy pillanatra a Spotify appot, majd lépj vissza!',
  };
}

/**
 * Transfers Spotify Connect playback to the unrestricted mobile device
 * (preferring Smartphone/Tablet) so iOS AirPlay 2 can stream all audio to Sonos.
 */
export async function switchToPhoneForAirPlay(): Promise<SpotifyDevice | null> {
  const all = await getAllKnownDevices();
  const candidates = all.filter((d) => Boolean(d.id) && !d.is_restricted);
  if (candidates.length === 0) return null;

  const rank = (d: SpotifyDevice): number => {
    const t = (d.type || '').toLowerCase();
    if (t.includes('smartphone')) return 0;
    if (t.includes('tablet')) return 1;
    if (t.includes('computer')) return 2;
    return 3;
  };

  candidates.sort((a, b) => {
    const rDiff = rank(a) - rank(b);
    if (rDiff !== 0) return rDiff;
    return Number(b.is_active) - Number(a.is_active);
  });

  const chosen = candidates[0];
  await transferPlayback(chosen.id, false);
  return { ...chosen, is_active: true };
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
 * to localStorage, preventing fallback phones from hijacking speakers.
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

export function formatRestrictedError(
  platformOverride?: 'android-apk' | 'ios' | 'web'
): Error {
  const mode =
    platformOverride ??
    (isNativeAndroid() ? 'android-apk' : isIOSDevice() ? 'ios' : 'web');

  if (mode === 'android-apk') {
    return new Error(
      'A Spotify Web API minden külső appnál tiltja a Sonos vezérlését (403). Válaszd a Sonost az „Eszköz kiválasztása → Helyi Sonos (Wi-Fi)” listából!'
    );
  }
  if (mode === 'ios') {
    return new Error(
      'A Spotify Web API letiltja a közvetlen Sonos vezérlést (403). AirPlay 2-höz: válaszd a Sonost a Vezérlőközpont → AirPlay menüben, majd válassz „iPhone”-t az Eszköz kiválasztásában!'
    );
  }
  return new Error(
    'A Spotify Web API minden külső appnál letiltja a közvetlen Sonos vezérlést (403). Használd az Android APK-t (beépített Wi-Fi Sonos), iPhone AirPlay 2-t vagy Bluetooth-t!'
  );
}

export async function playTrack(
  uri: string,
  deviceId?: string,
  positionMs = 0,
  sonosSpeaker?: LocalSonosSpeaker | null,
  preferPhoneMode = false
): Promise<void> {
  if (sonosSpeaker && isNativeAndroid()) {
    await playSpotifyTrackOnSonos(sonosSpeaker, uri, positionMs);
    return;
  }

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

  // Best-effort check: ensure Spotify Connect actually switched to the requested track URI
  // instead of continuing a previous/autoplay song.
  const verifyPlayedTrack = (targetDeviceId?: string) => {
    setTimeout(async () => {
      try {
        const state = await spotifyFetch<{
          item?: { uri?: string; linked_from?: { uri?: string } };
        }>('/me/player');
        const activeUri = state?.item?.uri;
        const linkedUri = state?.item?.linked_from?.uri;
        if (!activeUri) return;
        if (activeUri === uri || linkedUri === uri) return;
        await sendPlay(targetDeviceId, safePos > 0);
      } catch {
        // Ignore transient verification errors
      }
    }, 650);
  };

  const tryPlayWithSeekFallback = async (targetDeviceId?: string) => {
    try {
      await sendPlay(targetDeviceId, true);
      verifyPlayedTrack(targetDeviceId);
    } catch (err) {
      if (isRestrictedDeviceError(err)) throw formatRestrictedError();
      if (safePos > 0 && !isNoActiveDeviceError(err)) {
        // Some Spotify Connect firmware rejects position_ms in initial PUT /play
        await sendPlay(targetDeviceId, false);
        setTimeout(() => {
          seekPlayback(safePos, targetDeviceId).catch(() => undefined);
        }, 600);
        verifyPlayedTrack(targetDeviceId);
        return;
      }
      throw err;
    }
  };

  const recoverPhoneAndPlay = async () => {
    let phone = await findPhoneDevice(deviceId).catch(() => null);
    if (!phone && isNativeAndroid()) {
      const attempted = await wakePhoneSpotifyBackground();
      if (attempted) {
        for (let i = 0; i < 5; i += 1) {
          await delay(400);
          phone = await findPhoneDevice(deviceId).catch(() => null);
          if (phone) break;
        }
      }
    }
    if (!phone?.id) {
      throw new Error(
        'A telefonod Spotify alkalmazása elaludt — koppints a „📱 Saját telefon (ébresztés)” gombra!'
      );
    }
    await transferPlayback(phone.id, false).catch(() => undefined);
    await delay(250);
    await tryPlayWithSeekFallback(phone.id);
  };

  // Dedicated "Saját telefon" mode: wake phone silently on 404, never hijack speakers/computers
  if (preferPhoneMode) {
    if (deviceId) {
      try {
        await tryPlayWithSeekFallback(deviceId);
        return;
      } catch (err) {
        if (isRestrictedDeviceError(err)) throw formatRestrictedError();
        if (!isNoActiveDeviceError(err)) throw err;
        await recoverPhoneAndPlay();
        return;
      }
    }
    await recoverPhoneAndPlay();
    return;
  }

  // Manual pinned device mode
  if (deviceId) {
    try {
      await tryPlayWithSeekFallback(deviceId);
      return;
    } catch (err) {
      if (isRestrictedDeviceError(err)) throw formatRestrictedError();
      if (!isNoActiveDeviceError(err)) throw err;
      // Wake/transfer to pinned speaker once before falling back
      try {
        await transferPlayback(deviceId, false);
        await delay(350);
        await tryPlayWithSeekFallback(deviceId);
        return;
      } catch (transferErr) {
        if (isRestrictedDeviceError(transferErr)) throw formatRestrictedError();
        const fallback = await findBestAvailableDevice(deviceId);
        if (!fallback?.id) throw err;
        await tryPlayWithSeekFallback(fallback.id);
        return;
      }
    }
  }

  // Auto mode: omit device_id so active unrestricted Spotify Connect speaker stays active
  try {
    await tryPlayWithSeekFallback(undefined);
  } catch (err) {
    if (isRestrictedDeviceError(err)) throw formatRestrictedError();
    if (!isNoActiveDeviceError(err)) throw err;

    const fallback = await findBestAvailableDevice();
    if (!fallback?.id) throw err;

    if (!fallback.is_active) {
      await transferPlayback(fallback.id, false).catch(() => undefined);
      await delay(300);
    }
    await tryPlayWithSeekFallback(fallback.id);
  }
}

export async function resumePlayback(
  deviceId?: string,
  sonosSpeaker?: LocalSonosSpeaker | null,
  preferPhoneMode = false
): Promise<void> {
  if (sonosSpeaker && isNativeAndroid()) {
    await resumeSonos(sonosSpeaker);
    return;
  }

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
    if (preferPhoneMode) {
      let phone = await findPhoneDevice(deviceId).catch(() => null);
      if (!phone && isNativeAndroid()) {
        const attempted = await wakePhoneSpotifyBackground();
        if (attempted) {
          for (let i = 0; i < 5; i += 1) {
            await delay(400);
            phone = await findPhoneDevice(deviceId).catch(() => null);
            if (phone) break;
          }
        }
      }
      if (!phone?.id) {
        throw new Error(
          'A telefonod Spotify alkalmazása elaludt — koppints a „📱 Saját telefon (ébresztés)” gombra!'
        );
      }
      await transferPlayback(phone.id, false).catch(() => undefined);
      await delay(250);
      await sendResume(phone.id);
      return;
    }
    const fallback = await findBestAvailableDevice(deviceId);
    if (!fallback?.id) throw err;
    if (!fallback.is_active) {
      await transferPlayback(fallback.id, false).catch(() => undefined);
      await delay(250);
    }
    await sendResume(fallback.id);
  }
}

export async function pausePlayback(
  deviceId?: string,
  sonosSpeaker?: LocalSonosSpeaker | null
): Promise<void> {
  if (sonosSpeaker && isNativeAndroid()) {
    await pauseSonos(sonosSpeaker);
    return;
  }
  const query = deviceId ? `?device_id=${encodeURIComponent(deviceId)}` : '';
  await spotifyFetch<void>(`/me/player/pause${query}`, {
    method: 'PUT',
  });
}

export async function seekPlayback(
  positionMs: number,
  deviceId?: string,
  sonosSpeaker?: LocalSonosSpeaker | null
): Promise<void> {
  if (sonosSpeaker && isNativeAndroid()) {
    await seekSonos(sonosSpeaker, positionMs);
    return;
  }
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
