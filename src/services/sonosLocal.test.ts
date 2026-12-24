import { beforeEach, describe, expect, it, vi } from 'vitest';

const { pluginMock, mockState } = vi.hoisted(() => ({
  pluginMock: {
    discoverSpeakers: vi.fn(),
    playSpotifyTrack: vi.fn(),
    pause: vi.fn(),
    resume: vi.fn(),
    seek: vi.fn(),
    getPositionMs: vi.fn(),
  },
  mockState: {
    nativePlatform: false,
    platformName: 'web',
  },
}));

vi.mock('@capacitor/core', () => ({
  Capacitor: {
    isNativePlatform: () => mockState.nativePlatform,
    getPlatform: () => mockState.platformName,
  },
  registerPlugin: () => pluginMock,
}));

import {
  discoverSonosSpeakers,
  extractSpotifyTrackId,
  formatSonosRelTime,
  getSonosPositionMs,
  parseSonosRelTime,
  pauseSonos,
  playSpotifyTrackOnSonos,
  resumeSonos,
  seekSonos,
  type LocalSonosSpeaker,
} from './sonosLocal';

const SAMPLE_SPEAKER: LocalSonosSpeaker = {
  ip: '192.168.1.50',
  uuid: 'RINCON_AAA111',
  name: 'Nappali',
  coordinatorIp: '192.168.1.40',
  coordinatorUuid: 'RINCON_COORD',
  memberNames: ['Nappali', 'Konyha'],
};

describe('sonosLocal helpers and wrappers', () => {
  beforeEach(() => {
    mockState.nativePlatform = true;
    mockState.platformName = 'android';
    Object.values(pluginMock).forEach((fn) => fn.mockReset());
  });

  it('extracts Spotify track IDs from URIs and URLs', () => {
    expect(extractSpotifyTrackId('spotify:track:4iV5W9uYEdYUVa79Axb7Rh')).toBe(
      '4iV5W9uYEdYUVa79Axb7Rh'
    );
    expect(
      extractSpotifyTrackId(
        'https://open.spotify.com/track/4iV5W9uYEdYUVa79Axb7Rh?si=abc'
      )
    ).toBe('4iV5W9uYEdYUVa79Axb7Rh');
    expect(extractSpotifyTrackId('spotify:album:123')).toBeNull();
  });

  it('formats and parses Sonos REL_TIME accurately', () => {
    expect(formatSonosRelTime(0)).toBe('00:00:00');
    expect(formatSonosRelTime(30000)).toBe('00:00:30');
    expect(formatSonosRelTime(3725000)).toBe('01:02:05');

    expect(parseSonosRelTime('00:00:30')).toBe(30000);
    expect(parseSonosRelTime('01:02:05')).toBe(3725000);
    expect(parseSonosRelTime('invalid')).toBeNull();
  });

  it('returns empty list on non-Android platforms during discovery', async () => {
    mockState.nativePlatform = false;
    mockState.platformName = 'web';
    await expect(discoverSonosSpeakers()).resolves.toEqual([]);
    expect(pluginMock.discoverSpeakers).not.toHaveBeenCalled();
  });

  it('targets coordinator IP when calling native SonosPlugin methods', async () => {
    pluginMock.discoverSpeakers.mockResolvedValueOnce({
      speakers: [SAMPLE_SPEAKER],
    });
    pluginMock.playSpotifyTrack.mockResolvedValueOnce({
      ok: true,
      usedCoordinatorIp: '192.168.1.40',
    });
    pluginMock.pause.mockResolvedValueOnce(undefined);
    pluginMock.resume.mockResolvedValueOnce(undefined);
    pluginMock.seek.mockResolvedValueOnce(undefined);
    pluginMock.getPositionMs.mockResolvedValueOnce({ positionMs: 42000 });

    const speakers = await discoverSonosSpeakers();
    expect(speakers).toEqual([SAMPLE_SPEAKER]);

    await playSpotifyTrackOnSonos(
      SAMPLE_SPEAKER,
      'spotify:track:abc123',
      30000
    );
    expect(pluginMock.playSpotifyTrack).toHaveBeenCalledWith({
      ip: '192.168.1.40',
      coordinatorUuid: 'RINCON_COORD',
      trackUri: 'spotify:track:abc123',
      positionMs: 30000,
    });

    await pauseSonos(SAMPLE_SPEAKER);
    expect(pluginMock.pause).toHaveBeenCalledWith({ ip: '192.168.1.40' });

    await resumeSonos(SAMPLE_SPEAKER);
    expect(pluginMock.resume).toHaveBeenCalledWith({ ip: '192.168.1.40' });

    await seekSonos(SAMPLE_SPEAKER, 15000);
    expect(pluginMock.seek).toHaveBeenCalledWith({
      ip: '192.168.1.40',
      positionMs: 15000,
    });

    await expect(getSonosPositionMs(SAMPLE_SPEAKER)).resolves.toBe(42000);
  });
});
