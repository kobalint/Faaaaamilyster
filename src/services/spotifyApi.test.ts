import { describe, expect, it, vi } from 'vitest';
import type { Track } from '../types/game';
import {
  deduplicateTracks,
  extractPlaylistId,
  fetchTracksForPlaylists,
  formatPlaylistFailureWarning,
  normalizeTrackSignature,
  parsePlaylistItemToTrack,
} from './spotifyApi';

vi.mock('./spotifyAuth', () => ({
  getValidAccessToken: vi.fn(async () => 'mock-token'),
  refreshAccessToken: vi.fn(async () => 'mock-token'),
  SpotifyAuthError: class extends Error {},
}));

describe('extractPlaylistId', () => {
  it('extracts ID from full URL, URI, and raw ID', () => {
    expect(
      extractPlaylistId(
        'https://open.spotify.com/playlist/37i9dQZF1DXcBWIGoYBM5M?si=abc123'
      )
    ).toBe('37i9dQZF1DXcBWIGoYBM5M');
    expect(
      extractPlaylistId('spotify:playlist:37i9dQZF1DXcBWIGoYBM5M')
    ).toBe('37i9dQZF1DXcBWIGoYBM5M');
    expect(extractPlaylistId('37i9dQZF1DXcBWIGoYBM5M')).toBe(
      '37i9dQZF1DXcBWIGoYBM5M'
    );
    expect(extractPlaylistId('https://example.com/nope')).toBeNull();
  });
});

describe('parsePlaylistItemToTrack (2026 & legacy Spotify schema)', () => {
  it('parses Feb 2026 entry.item schema', () => {
    const track = parsePlaylistItemToTrack({
      is_local: false,
      item: {
        id: 'trk1',
        uri: 'spotify:track:trk1',
        name: 'Gyöngyhajú lány',
        type: 'track',
        duration_ms: 349000,
        artists: [{ name: 'Omega' }],
        album: {
          name: '10000 lépés',
          release_date: '1969-01-01',
          images: [{ url: 'https://i.scdn.co/image/123' }],
        },
      },
    });

    expect(track).not.toBeNull();
    expect(track?.year).toBe(1969);
    expect(track?.originalYear).toBe(1969);
    expect(track?.artists).toBe('Omega');
  });

  it('falls back to legacy entry.track schema and applies yearOverrides', () => {
    const track = parsePlaylistItemToTrack(
      {
        track: {
          id: 'trk2',
          uri: 'spotify:track:trk2',
          name: 'Dancing Queen',
          type: 'track',
          artists: [{ name: 'ABBA' }],
          album: {
            name: 'Gold (Greatest Hits)',
            release_date: '1992',
          },
        },
      },
      { trk2: 1976 }
    );

    expect(track).not.toBeNull();
    expect(track?.year).toBe(1976);
    expect(track?.originalYear).toBe(1992);
  });

  it('skips local tracks and podcast episodes', () => {
    expect(
      parsePlaylistItemToTrack({
        is_local: true,
        item: {
          id: 'loc1',
          uri: 'spotify:local:x',
          name: 'Local',
          type: 'track',
          album: { release_date: '2020' },
        },
      })
    ).toBeNull();

    expect(
      parsePlaylistItemToTrack({
        item: {
          id: 'ep1',
          uri: 'spotify:episode:ep1',
          name: 'Podcast',
          type: 'episode',
          album: { release_date: '2024' },
        },
      })
    ).toBeNull();
  });
});

function makeTrack(
  id: string,
  title: string,
  artists: string,
  year: number
): Track {
  return {
    id,
    uri: `spotify:track:${id}`,
    title,
    artists,
    albumName: 'Album',
    releaseDate: String(year),
    year,
    originalYear: year,
    durationMs: 200000,
  };
}

describe('normalizeTrackSignature & deduplicateTracks', () => {
  it('normalizes remaster/deluxe tags and accents consistently', () => {
    expect(
      normalizeTrackSignature('Bohemian Rhapsody - 2011 Remaster', 'Queen')
    ).toBe(
      normalizeTrackSignature(
        'Bohemian Rhapsody (Deluxe Edition)',
        'Queen, Adam Lambert'
      )
    );
    expect(
      normalizeTrackSignature('Gyöngyhajú lány (Remastered)', 'Omega')
    ).toBe('gyongyhaju lany::omega');
  });

  it('deduplicates across IDs and remasters while keeping the older year', () => {
    const t1 = makeTrack('id1', 'Billie Jean (Remastered 2008)', 'Michael Jackson', 2008);
    const t2 = makeTrack('id1', 'Billie Jean (Remastered 2008)', 'Michael Jackson', 2008);
    const t3 = makeTrack('id2', 'Billie Jean', 'Michael Jackson', 1982);
    const t4 = makeTrack('id3', 'Take On Me', 'a-ha', 1985);

    const { tracks, duplicatesRemoved } = deduplicateTracks([t1, t2, t3, t4]);
    expect(duplicatesRemoved).toBe(2);
    expect(tracks).toHaveLength(2);
    expect(tracks[0].id).toBe('id2');
    expect(tracks[0].year).toBe(1982);
    expect(tracks[1].id).toBe('id3');
  });

  it('isolates failing external playlists while merging working ones', async () => {
    const fetchMock = vi.fn(async (url: string) => {
      if (url.includes('pl-fail')) {
        return {
          ok: false,
          status: 403,
          text: async () => JSON.stringify({ error: { message: 'Forbidden' } }),
        };
      }
      if (url.includes('pl-ok-1')) {
        return {
          ok: true,
          status: 200,
          text: async () =>
            JSON.stringify({
              items: [
                {
                  item: {
                    id: 'a1',
                    uri: 'spotify:track:a1',
                    name: 'Africa (Remaster)',
                    type: 'track',
                    artists: [{ name: 'Toto' }],
                    album: { name: 'Greatest Hits', release_date: '1999' },
                  },
                },
              ],
              next: null,
            }),
        };
      }
      return {
        ok: true,
        status: 200,
        text: async () =>
          JSON.stringify({
            items: [
              {
                item: {
                  id: 'a2',
                  uri: 'spotify:track:a2',
                  name: 'Africa',
                  type: 'track',
                  artists: [{ name: 'Toto' }],
                  album: { name: 'Toto IV', release_date: '1982' },
                },
              },
            ],
            next: null,
          }),
      };
    });
    vi.stubGlobal('fetch', fetchMock);

    const result = await fetchTracksForPlaylists(['pl-ok-1', 'pl-fail', 'pl-ok-2']);
    expect(result.tracks).toHaveLength(1);
    expect(result.tracks[0].year).toBe(1982);
    expect(result.duplicatesRemoved).toBe(1);
    expect(result.failedPlaylists).toHaveLength(1);
    expect(result.failedPlaylists[0].id).toBe('pl-fail');
    expect(formatPlaylistFailureWarning(result)).toContain('Közös lista');

    vi.unstubAllGlobals();
  });
});
