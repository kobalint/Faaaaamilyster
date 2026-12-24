import { Capacitor, registerPlugin } from '@capacitor/core';

export interface LocalSonosSpeaker {
  ip: string;
  uuid: string;
  name: string;
  coordinatorIp: string;
  coordinatorUuid: string;
  memberNames?: string[];
}

interface SonosLocalPlugin {
  discoverSpeakers(options?: {
    manualIp?: string;
  }): Promise<{ speakers: LocalSonosSpeaker[] }>;
  playSpotifyTrack(options: {
    ip: string;
    coordinatorUuid?: string;
    trackUri: string;
    positionMs?: number;
  }): Promise<{ ok: boolean; usedCoordinatorIp?: string }>;
  pause(options: { ip: string }): Promise<void>;
  resume(options: { ip: string }): Promise<void>;
  seek(options: { ip: string; positionMs: number }): Promise<void>;
  getPositionMs(options: { ip: string }): Promise<{ positionMs: number }>;
}

const SonosLocal = registerPlugin<SonosLocalPlugin>('SonosLocal');

export function isNativeAndroid(): boolean {
  return Capacitor.isNativePlatform() && Capacitor.getPlatform() === 'android';
}

export function isIOSDevice(): boolean {
  if (Capacitor.isNativePlatform() && Capacitor.getPlatform() === 'ios') {
    return true;
  }
  if (typeof navigator === 'undefined') return false;
  const ua = navigator.userAgent || '';
  if (/iPad|iPhone|iPod/i.test(ua)) return true;
  return navigator.platform === 'MacIntel' && (navigator.maxTouchPoints ?? 0) > 1;
}

export function extractSpotifyTrackId(uri: string): string | null {
  if (!uri) return null;
  const uriMatch = uri.match(/spotify:track:([A-Za-z0-9]+)/);
  if (uriMatch) return uriMatch[1];
  const urlMatch = uri.match(/open\.spotify\.com\/track\/([A-Za-z0-9]+)/);
  if (urlMatch) return urlMatch[1];
  return null;
}

export function formatSonosRelTime(positionMs: number): string {
  const totalSeconds = Math.max(0, Math.floor(positionMs / 1000));
  const hours = Math.floor(totalSeconds / 3600);
  const minutes = Math.floor((totalSeconds % 3600) / 60);
  const seconds = totalSeconds % 60;
  return [hours, minutes, seconds]
    .map((n) => String(n).padStart(2, '0'))
    .join(':');
}

export function parseSonosRelTime(relTime: string): number | null {
  if (!relTime) return null;
  const parts = relTime.trim().split(':');
  if (parts.length !== 3) return null;
  const [h, m, s] = parts.map((p) => Number.parseInt(p, 10));
  if ([h, m, s].some((n) => Number.isNaN(n) || n < 0)) return null;
  return (h * 3600 + m * 60 + s) * 1000;
}

function getTargetIp(speaker: LocalSonosSpeaker): string {
  return speaker.coordinatorIp || speaker.ip;
}

export async function discoverSonosSpeakers(
  manualIp?: string
): Promise<LocalSonosSpeaker[]> {
  if (!isNativeAndroid()) return [];
  const res = await SonosLocal.discoverSpeakers(
    manualIp ? { manualIp: manualIp.trim() } : {}
  );
  return Array.isArray(res?.speakers) ? res.speakers : [];
}

export async function playSpotifyTrackOnSonos(
  speaker: LocalSonosSpeaker,
  trackUri: string,
  positionMs = 0
): Promise<{ usedCoordinatorIp?: string }> {
  if (!extractSpotifyTrackId(trackUri)) {
    throw new Error(`Érvénytelen Spotify dal URI: ${trackUri}`);
  }
  const res = await SonosLocal.playSpotifyTrack({
    ip: getTargetIp(speaker),
    coordinatorUuid: speaker.coordinatorUuid || speaker.uuid,
    trackUri,
    positionMs: Math.max(0, Math.floor(positionMs)),
  });
  return { usedCoordinatorIp: res?.usedCoordinatorIp };
}

export async function pauseSonos(speaker: LocalSonosSpeaker): Promise<void> {
  await SonosLocal.pause({ ip: getTargetIp(speaker) });
}

export async function resumeSonos(speaker: LocalSonosSpeaker): Promise<void> {
  await SonosLocal.resume({ ip: getTargetIp(speaker) });
}

export async function seekSonos(
  speaker: LocalSonosSpeaker,
  positionMs: number
): Promise<void> {
  await SonosLocal.seek({
    ip: getTargetIp(speaker),
    positionMs: Math.max(0, Math.floor(positionMs)),
  });
}

export async function getSonosPositionMs(
  speaker: LocalSonosSpeaker
): Promise<number | null> {
  try {
    const res = await SonosLocal.getPositionMs({ ip: getTargetIp(speaker) });
    return typeof res?.positionMs === 'number' && res.positionMs >= 0
      ? res.positionMs
      : null;
  } catch {
    return null;
  }
}
