import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { SpotifyDevice } from '../types/game';
import type { LocalSonosSpeaker } from './sonosLocal';

const spotifyFetchMock = vi.fn();
const isNativeAndroidMock = vi.fn(() => false);
const isIOSDeviceMock = vi.fn(() => false);
const playSpotifyTrackOnSonosMock = vi.fn();
const pauseSonosMock = vi.fn();
const resumeSonosMock = vi.fn();
const seekSonosMock = vi.fn();
const getSonosPositionMsMock = vi.fn();
const wakePhoneSpotifyBackgroundMock = vi.fn(async () => false);
const launchPhoneSpotifyForWakeMock = vi.fn(async () => false);

vi.mock('./spotifyApi', () => ({
  spotifyFetch: (...args: unknown[]) => spotifyFetchMock(...args),
}));

vi.mock('./phoneSpotify', () => ({
  wakePhoneSpotifyBackground: () => wakePhoneSpotifyBackgroundMock(),
  launchPhoneSpotifyForWake: () => launchPhoneSpotifyForWakeMock(),
}));

vi.mock('./sonosLocal', async () => {
  const actual = await vi.importActual<typeof import('./sonosLocal')>(
    './sonosLocal'
  );
  return {
    ...actual,
    isNativeAndroid: () => isNativeAndroidMock(),
    isIOSDevice: () => isIOSDeviceMock(),
    playSpotifyTrackOnSonos: (...args: unknown[]) =>
      playSpotifyTrackOnSonosMock(...args),
    pauseSonos: (...args: unknown[]) => pauseSonosMock(...args),
    resumeSonos: (...args: unknown[]) => resumeSonosMock(...args),
    seekSonos: (...args: unknown[]) => seekSonosMock(...args),
    getSonosPositionMs: (...args: unknown[]) =>
      getSonosPositionMsMock(...args),
  };
});

import {
  activateThisPhonePlayback,
  findBestAvailableDevice,
  formatRestrictedError,
  getAllKnownDevices,
  getPlaybackPositionMs,
  pausePlayback,
  playTrack,
  resumePlayback,
  seekPlayback,
  switchToPhoneForAirPlay,
  transferPlayback,
} from './spotifyPlayer';

function makeDevice(overrides: Partial<SpotifyDevice>): SpotifyDevice {
  return {
    id: 'dev-1',
    name: 'Device 1',
    type: 'Smartphone',
    is_active: false,
    volume_percent: 50,
    ...overrides,
  };
}

const SAMPLE_SONOS: LocalSonosSpeaker = {
  ip: '192.168.1.50',
  uuid: 'RINCON_123',
  name: 'Nappali',
  coordinatorIp: '192.168.1.50',
  coordinatorUuid: 'RINCON_123',
};

describe('spotifyPlayer Sonos, AirPlay 2 & Connect handling', () => {
  beforeEach(() => {
    spotifyFetchMock.mockReset();
    isNativeAndroidMock.mockReturnValue(false);
    isIOSDeviceMock.mockReturnValue(false);
    playSpotifyTrackOnSonosMock.mockReset();
    pauseSonosMock.mockReset();
    resumeSonosMock.mockReset();
    seekSonosMock.mockReset();
    getSonosPositionMsMock.mockReset();
    wakePhoneSpotifyBackgroundMock.mockReset();
    wakePhoneSpotifyBackgroundMock.mockResolvedValue(false);
    launchPhoneSpotifyForWakeMock.mockReset();
    launchPhoneSpotifyForWakeMock.mockResolvedValue(false);
  });

  it('omits ?device_id in auto mode so active unrestricted speaker stays active', async () => {
    spotifyFetchMock.mockResolvedValueOnce(undefined);
    await playTrack('spotify:track:abc', undefined, 0);

    expect(spotifyFetchMock).toHaveBeenCalledWith('/me/player/play', {
      method: 'PUT',
      body: JSON.stringify({ uris: ['spotify:track:abc'] }),
    });
  });

  it('merges /me/player/devices with active /me/player device (Sonos)', async () => {
    const phone = makeDevice({ id: 'phone-1', name: 'iPhone', type: 'Smartphone' });
    const sonos = makeDevice({
      id: 'sonos-1',
      name: 'Nappali Sonos',
      type: 'Speaker',
      is_active: true,
    });

    spotifyFetchMock.mockImplementation((endpoint: string) => {
      if (endpoint === '/me/player/devices') {
        return Promise.resolve({ devices: [phone] });
      }
      if (endpoint === '/me/player') {
        return Promise.resolve({ device: sonos });
      }
      return Promise.resolve(undefined);
    });

    const devices = await getAllKnownDevices();
    expect(devices.map((d) => d.id)).toEqual(['sonos-1', 'phone-1']);
    expect(devices[0].is_active).toBe(true);
  });

  it('prefers Speaker/CastAudio over Smartphone when picking a fallback device', async () => {
    const phone = makeDevice({ id: 'phone-1', name: 'iPhone', type: 'Smartphone' });
    const sonos = makeDevice({
      id: 'sonos-1',
      name: 'Sonos One',
      type: 'Speaker',
      is_active: false,
    });

    spotifyFetchMock.mockImplementation((endpoint: string) => {
      if (endpoint === '/me/player/devices') {
        return Promise.resolve({ devices: [phone, sonos] });
      }
      if (endpoint === '/me/player') {
        return Promise.resolve({ device: null });
      }
      return Promise.resolve(undefined);
    });

    const best = await findBestAvailableDevice();
    expect(best?.id).toBe('sonos-1');
  });

  it('transfers playback to manual device on 404 before falling back', async () => {
    const calls: string[] = [];
    spotifyFetchMock.mockImplementation((endpoint: string, init?: { method?: string }) => {
      calls.push(`${init?.method ?? 'GET'} ${endpoint}`);
      if (calls.length === 1) {
        return Promise.reject(new Error('404 No active device found'));
      }
      return Promise.resolve(undefined);
    });

    await playTrack('spotify:track:xyz', 'sonos-1', 0);

    expect(calls[0]).toBe('PUT /me/player/play?device_id=sonos-1');
    expect(calls[1]).toBe('PUT /me/player');
    expect(calls[2]).toBe('PUT /me/player/play?device_id=sonos-1');
  });

  it('exposes transferPlayback helper with device_ids array', async () => {
    spotifyFetchMock.mockResolvedValueOnce(undefined);
    await transferPlayback('sonos-9', false);
    expect(spotifyFetchMock).toHaveBeenCalledWith('/me/player', {
      method: 'PUT',
      body: JSON.stringify({ device_ids: ['sonos-9'], play: false }),
    });
  });

  it('returns honest platform-specific guidance on restricted 403 error', async () => {
    isNativeAndroidMock.mockReturnValue(true);
    spotifyFetchMock.mockRejectedValueOnce(new Error('403 Device is restricted'));
    await expect(playTrack('spotify:track:r1', undefined, 0)).rejects.toThrow(
      /Helyi Sonos \(Wi-Fi\)/i
    );

    expect(formatRestrictedError('ios').message).toMatch(/AirPlay 2/i);
    expect(formatRestrictedError('web').message).toMatch(/Android APK/i);
    expect(formatRestrictedError('web').message).not.toMatch(/válaszd ki a Sonost, ne a Sonos appból/i);
  });

  it('routes playback directly to local Sonos UPnP on native Android APK without calling Spotify Web API', async () => {
    isNativeAndroidMock.mockReturnValue(true);
    playSpotifyTrackOnSonosMock.mockResolvedValueOnce({
      usedCoordinatorIp: '192.168.1.50',
    });
    pauseSonosMock.mockResolvedValueOnce(undefined);
    resumeSonosMock.mockResolvedValueOnce(undefined);
    seekSonosMock.mockResolvedValueOnce(undefined);
    getSonosPositionMsMock.mockResolvedValueOnce(21000);

    await playTrack('spotify:track:local1', undefined, 30000, SAMPLE_SONOS);
    await resumePlayback(undefined, SAMPLE_SONOS);
    await pausePlayback(undefined, SAMPLE_SONOS);
    await seekPlayback(15000, undefined, SAMPLE_SONOS);
    const pos = await getPlaybackPositionMs(SAMPLE_SONOS);

    expect(pos).toBe(21000);
    expect(playSpotifyTrackOnSonosMock).toHaveBeenCalledWith(
      SAMPLE_SONOS,
      'spotify:track:local1',
      30000
    );
    expect(resumeSonosMock).toHaveBeenCalledWith(SAMPLE_SONOS);
    expect(pauseSonosMock).toHaveBeenCalledWith(SAMPLE_SONOS);
    expect(seekSonosMock).toHaveBeenCalledWith(SAMPLE_SONOS, 15000);
    expect(spotifyFetchMock).not.toHaveBeenCalled();
  });

  it('switchToPhoneForAirPlay transfers playback to unrestricted Smartphone skipping restricted Sonos', async () => {
    const sonos = makeDevice({
      id: 'sonos-1',
      name: 'Nappali Sonos',
      type: 'Speaker',
      is_active: true,
      is_restricted: true,
    });
    const computer = makeDevice({
      id: 'mac-1',
      name: 'MacBook',
      type: 'Computer',
      is_active: false,
    });
    const iphone = makeDevice({
      id: 'iphone-1',
      name: 'iPhone',
      type: 'Smartphone',
      is_active: false,
    });

    spotifyFetchMock.mockImplementation((endpoint: string) => {
      if (endpoint === '/me/player/devices') {
        return Promise.resolve({ devices: [sonos, computer, iphone] });
      }
      if (endpoint === '/me/player') {
        return Promise.resolve(undefined);
      }
      return Promise.resolve(undefined);
    });

    const chosen = await switchToPhoneForAirPlay();
    expect(chosen?.id).toBe('iphone-1');
    expect(spotifyFetchMock).toHaveBeenCalledWith('/me/player', {
      method: 'PUT',
      body: JSON.stringify({ device_ids: ['iphone-1'], play: false }),
    });
  });

  it('re-sends play when Spotify reports a different active track URI after playTrack', async () => {
    vi.useFakeTimers();
    try {
      let playCount = 0;
      spotifyFetchMock.mockImplementation((endpoint: string, init?: { method?: string }) => {
        if (endpoint === '/me/player/play' && init?.method === 'PUT') {
          playCount += 1;
          return Promise.resolve(undefined);
        }
        if (endpoint === '/me/player') {
          return Promise.resolve({
            item: { uri: 'spotify:track:WRONG_OLD_TRACK' },
          });
        }
        return Promise.resolve(undefined);
      });

      await playTrack('spotify:track:CORRECT_TRACK', undefined, 0);
      await vi.advanceTimersByTimeAsync(750);

      expect(playCount).toBe(2);
    } finally {
      vi.useRealTimers();
    }
  });

  it('activateThisPhonePlayback silently wakes Android Spotify in background and transfers playback', async () => {
    vi.useFakeTimers();
    try {
      isNativeAndroidMock.mockReturnValue(true);
      wakePhoneSpotifyBackgroundMock.mockResolvedValueOnce(true);

      let deviceChecks = 0;
      const myPhone = makeDevice({
        id: 'my-android',
        name: 'Galaxy S24',
        type: 'Smartphone',
        is_active: false,
      });

      spotifyFetchMock.mockImplementation((endpoint: string, init?: { method?: string }) => {
        if (endpoint === '/me/player/devices') {
          deviceChecks += 1;
          return Promise.resolve({
            devices: deviceChecks >= 2 ? [myPhone] : [],
          });
        }
        if (endpoint === '/me/player' && init?.method === 'PUT') {
          return Promise.resolve(undefined);
        }
        return Promise.resolve({ device: null });
      });

      const promise = activateThisPhonePlayback({ allowColdLaunch: true });
      await vi.advanceTimersByTimeAsync(1200);
      const res = await promise;

      expect(wakePhoneSpotifyBackgroundMock).toHaveBeenCalledTimes(1);
      expect(launchPhoneSpotifyForWakeMock).not.toHaveBeenCalled();
      expect(res).toEqual({
        status: 'ready',
        device: { ...myPhone, is_active: true },
      });
    } finally {
      vi.useRealTimers();
    }
  });

  it('activateThisPhonePlayback falls back to cold launch when background wake does not reveal a phone', async () => {
    vi.useFakeTimers();
    try {
      isNativeAndroidMock.mockReturnValue(true);
      wakePhoneSpotifyBackgroundMock.mockResolvedValueOnce(true);
      launchPhoneSpotifyForWakeMock.mockResolvedValueOnce(true);

      spotifyFetchMock.mockImplementation((endpoint: string) => {
        if (endpoint === '/me/player/devices') {
          return Promise.resolve({ devices: [] });
        }
        return Promise.resolve({ device: null });
      });

      const promise = activateThisPhonePlayback({ allowColdLaunch: true });
      await vi.advanceTimersByTimeAsync(3000);
      const res = await promise;

      expect(wakePhoneSpotifyBackgroundMock).toHaveBeenCalledTimes(1);
      expect(launchPhoneSpotifyForWakeMock).toHaveBeenCalledTimes(1);
      expect(res).toEqual({ status: 'launched' });
    } finally {
      vi.useRealTimers();
    }
  });

  it('playTrack in preferPhoneMode wakes sleeping phone on 404 and never hijacks a computer', async () => {
    vi.useFakeTimers();
    try {
      isNativeAndroidMock.mockReturnValue(true);
      wakePhoneSpotifyBackgroundMock.mockResolvedValueOnce(true);

      const laptop = makeDevice({
        id: 'laptop-1',
        name: 'MacBook',
        type: 'Computer',
      });
      const phone = makeDevice({
        id: 'phone-1',
        name: 'Pixel 9',
        type: 'Smartphone',
      });
      let devicesPolls = 0;
      const playCalls: string[] = [];

      spotifyFetchMock.mockImplementation((endpoint: string, init?: { method?: string }) => {
        if (endpoint.startsWith('/me/player/play') && init?.method === 'PUT') {
          playCalls.push(endpoint);
          if (playCalls.length === 1) {
            return Promise.reject(new Error('404 No active device found'));
          }
          return Promise.resolve(undefined);
        }
        if (endpoint === '/me/player/devices') {
          devicesPolls += 1;
          return Promise.resolve({
            devices: devicesPolls >= 2 ? [laptop, phone] : [laptop],
          });
        }
        return Promise.resolve(undefined);
      });

      const promise = playTrack('spotify:track:phone1', 'phone-1', 0, null, true);
      await vi.advanceTimersByTimeAsync(1500);
      await promise;

      expect(wakePhoneSpotifyBackgroundMock).toHaveBeenCalledTimes(1);
      expect(playCalls[playCalls.length - 1]).toBe(
        '/me/player/play?device_id=phone-1'
      );
    } finally {
      vi.useRealTimers();
    }
  });
});
