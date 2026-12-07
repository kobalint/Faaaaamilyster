import { useCallback, useEffect, useState } from 'react';
import {
  Check,
  ExternalLink,
  Laptop,
  RefreshCw,
  Smartphone,
  Speaker,
  Tv,
  X,
} from 'lucide-react';
import type { SpotifyDevice } from '../types/game';
import { getDevices, openSpotifyAppDeepLink } from '../services/spotifyPlayer';

interface DevicePickerProps {
  isOpen: boolean;
  selectedDeviceId?: string;
  onSelectDevice: (device: SpotifyDevice) => void;
  onClose: () => void;
}

function DeviceIcon({ type }: { type: string }) {
  const normalized = type.toLowerCase();
  if (normalized.includes('smartphone')) return <Smartphone className="h-5 w-5" />;
  if (normalized.includes('computer')) return <Laptop className="h-5 w-5" />;
  if (normalized.includes('tv')) return <Tv className="h-5 w-5" />;
  return <Speaker className="h-5 w-5" />;
}

export function DevicePicker({
  isOpen,
  selectedDeviceId,
  onSelectDevice,
  onClose,
}: DevicePickerProps) {
  const [devices, setDevices] = useState<SpotifyDevice[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const loadDevices = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const list = await getDevices();
      setDevices(list);
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : 'Nem sikerült lekérni a Spotify eszközöket.'
      );
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (isOpen) {
      loadDevices();
    }
  }, [isOpen, loadDevices]);

  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/70 p-4 backdrop-blur-sm sm:items-center">
      <div className="w-full max-w-md rounded-3xl border border-white/15 bg-[#18112C] p-5 shadow-2xl">
        <div className="flex items-center justify-between">
          <h3 className="text-lg font-extrabold text-white">
            Spotify lejátszó eszköz
          </h3>
          <button
            type="button"
            onClick={onClose}
            className="rounded-full bg-white/10 p-2 text-white/70 hover:text-white"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <p className="mt-2 rounded-2xl border border-cyan-400/25 bg-cyan-500/10 p-3 text-xs leading-relaxed text-cyan-100">
          💡 Tipp: Ha Bluetooth hangszórón, TV-n vagy egy külön telefonon játszod le a zenét, még a lezárt képernyő értesítése sem fogja elárulni a dal címét!
        </p>

        <div className="mt-4 flex items-center justify-between">
          <span className="text-xs font-semibold uppercase tracking-wider text-white/50">
            Elérhető eszközök
          </span>
          <button
            type="button"
            onClick={loadDevices}
            disabled={loading}
            className="inline-flex items-center gap-1.5 rounded-xl bg-white/10 px-3 py-1.5 text-xs font-semibold text-white hover:bg-white/15 disabled:opacity-50"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
            Frissítés
          </button>
        </div>

        {error && (
          <p className="mt-3 rounded-xl bg-red-500/15 p-3 text-xs text-red-200">
            {error}
          </p>
        )}

        <div className="mt-3 max-h-60 space-y-2 overflow-y-auto">
          {!loading && devices.length === 0 && (
            <div className="rounded-2xl border border-dashed border-white/15 p-4 text-center text-sm text-white/70">
              <p>Nincs aktív Spotify eszköz.</p>
              <p className="mt-1 text-xs text-white/50">
                Nyisd meg a Spotify appot ezen a telefonon vagy a hangszórón, majd nyomj a Frissítésre!
              </p>
              <button
                type="button"
                onClick={openSpotifyAppDeepLink}
                className="mt-3 inline-flex items-center gap-1.5 rounded-xl bg-[#1DB954] px-4 py-2 text-xs font-bold text-black active:scale-95"
              >
                <ExternalLink className="h-3.5 w-3.5" />
                Spotify megnyitása
              </button>
            </div>
          )}

          {devices.map((device) => {
            const isSelected =
              selectedDeviceId === device.id ||
              (!selectedDeviceId && device.is_active);
            return (
              <button
                key={device.id}
                type="button"
                onClick={() => {
                  onSelectDevice(device);
                  onClose();
                }}
                className={`flex w-full items-center justify-between rounded-2xl border p-3.5 text-left transition active:scale-[0.98] ${
                  isSelected
                    ? 'border-[#1DB954] bg-[#1DB954]/15'
                    : 'border-white/10 bg-white/5 hover:bg-white/10'
                }`}
              >
                <div className="flex items-center gap-3">
                  <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-white/10 text-white">
                    <DeviceIcon type={device.type} />
                  </div>
                  <div>
                    <p className="text-sm font-bold text-white">{device.name}</p>
                    <p className="text-xs text-white/55">
                      {device.type}
                      {device.is_active ? ' • Aktív' : ''}
                    </p>
                  </div>
                </div>
                {isSelected && <Check className="h-5 w-5 text-[#1DB954]" />}
              </button>
            );
          })}
        </div>
      </div>
    </div>
  );
}
