import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { SpotifyDevice } from '../types/game';

const spotifyFetchMock = vi.fn();

vi.mock('./spotifyApi', () => ({
  spotifyFetch: (...args: unknown[]) => spotifyFetchMock(...args),
}));

import {
  findBestAvailableDevice,
  getAllKnownDevices,
  playTrack,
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

describe('spotifyPlayer Sonos & Connect handling', () => {
  beforeEach(() => {
    spotifyFetchMock.mockReset();
  });

  it('omits ?device_id in auto mode so active Sonos speaker stays active', async () => {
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

  it('returns clear Hungarian guidance on restricted Sonos 403 error', async () => {
    spotifyFetchMock.mockRejectedValueOnce(new Error('403 Device is restricted'));
    await expect(playTrack('spotify:track:r1', undefined, 0)).rejects.toThrow(
      /Spotify Connecttel/i
    );
  });
});
