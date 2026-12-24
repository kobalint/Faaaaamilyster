import { useCallback, useEffect, useState } from 'react';
import {
  AlertTriangle,
  Check,
  ExternalLink,
  Laptop,
  RefreshCw,
  Smartphone,
  Sparkles,
  Speaker,
  Tv,
  X,
} from 'lucide-react';
import type { SpotifyDevice } from '../types/game';
import type { DevicePinMode } from '../services/storage';
import {
  getAllKnownDevices,
  openSpotifyAppDeepLink,
} from '../services/spotifyPlayer';

interface DevicePickerProps {
  isOpen: boolean;
  devicePinMode?: DevicePinMode;
  selectedDeviceId?: string;
  onSelectDevice: (device: SpotifyDevice | null) => void;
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
  devicePinMode = 'auto',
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
      const list = await getAllKnownDevices();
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

  const isAutoSelected = devicePinMode !== 'manual' || !selectedDeviceId;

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
          🔊 <strong>Sonos / Spotify Connect tipp:</strong> indítsd el egyszer a
          zenét a <strong>Spotify appban</strong> a Sonoson, és hagyd az{' '}
          <strong>„Aktív Spotify eszköz követése”</strong> módot — így a játék
          nem vált vissza a telefonodra!
        </p>

        {/* Auto-follow active Spotify Connect device */}
        <button
          type="button"
          onClick={() => {
            onSelectDevice(null);
            onClose();
          }}
          className={`mt-3 flex w-full items-center justify-between rounded-2xl border p-3.5 text-left transition active:scale-[0.98] ${
            isAutoSelected
              ? 'border-[#1DB954] bg-[#1DB954]/15'
              : 'border-white/15 bg-white/5 hover:bg-white/10'
          }`}
        >
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[#1DB954]/20 text-[#1DB954]">
              <Sparkles className="h-5 w-5" />
            </div>
            <div>
              <p className="text-sm font-black text-white">
                Aktív Spotify eszköz követése
              </p>
              <p className="text-[11px] text-white/60">
                Ajánlott Sonos / Connect hangszórókhoz (nem rögzíti a telefont)
              </p>
            </div>
          </div>
          {isAutoSelected && <Check className="h-5 w-5 shrink-0 text-[#1DB954]" />}
        </button>

        <div className="mt-4 flex items-center justify-between">
          <span className="text-xs font-semibold uppercase tracking-wider text-white/50">
            Vagy rögzített eszköz választása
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

        <div className="mt-3 max-h-56 space-y-2 overflow-y-auto">
          {!loading && devices.length === 0 && (
            <div className="rounded-2xl border border-dashed border-white/15 p-4 text-center text-sm text-white/70">
              <p>Nincs aktív Spotify eszköz a listában.</p>
              <p className="mt-1 text-xs text-white/50">
                Nyisd meg a Spotify appot, válaszd ki a hangszórót (pl. Sonos), majd nyomj a Frissítésre!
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
              !isAutoSelected && selectedDeviceId === device.id;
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
                <div className="flex min-w-0 items-center gap-3">
                  <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-white/10 text-white">
                    <DeviceIcon type={device.type} />
                  </div>
                  <div className="min-w-0">
                    <p className="truncate text-sm font-bold text-white">
                      {device.name}
                    </p>
                    <p className="flex flex-wrap items-center gap-1.5 text-xs text-white/55">
                      <span>{device.type}</span>
                      {device.is_active && (
                        <span className="rounded-full bg-[#1DB954]/20 px-1.5 py-0.5 text-[10px] font-bold text-[#1DB954]">
                          Aktív
                        </span>
                      )}
                      {device.is_restricted && (
                        <span className="inline-flex items-center gap-0.5 rounded-full bg-amber-500/20 px-1.5 py-0.5 text-[10px] font-bold text-amber-200">
                          <AlertTriangle className="h-3 w-3" />
                          Korlátozott — indítsd Spotify Connecttel
                        </span>
                      )}
                    </p>
                  </div>
                </div>
                {isSelected && <Check className="h-5 w-5 shrink-0 text-[#1DB954]" />}
              </button>
            );
          })}
        </div>
      </div>
    </div>
  );
}
