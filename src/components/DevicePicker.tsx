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
  Wifi,
  X,
} from 'lucide-react';
import type { SpotifyDevice } from '../types/game';
import {
  discoverSonosSpeakers,
  isIOSDevice,
  isNativeAndroid,
  type LocalSonosSpeaker,
} from '../services/sonosLocal';
import type { DevicePinMode } from '../services/storage';
import {
  activateThisPhonePlayback,
  getAllKnownDevices,
  openSpotifyAppDeepLink,
  switchToPhoneForAirPlay,
} from '../services/spotifyPlayer';

interface DevicePickerProps {
  isOpen: boolean;
  devicePinMode?: DevicePinMode;
  selectedDeviceId?: string;
  selectedSonosSpeaker?: LocalSonosSpeaker | null;
  onSelectDevice: (device: SpotifyDevice | null) => void;
  onSelectPhoneMode?: (device?: SpotifyDevice) => void;
  onSelectSonosSpeaker?: (speaker: LocalSonosSpeaker) => void;
  onClose: () => void;
  platformOverride?: 'android-apk' | 'ios' | 'web';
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
  selectedSonosSpeaker = null,
  onSelectDevice,
  onSelectPhoneMode,
  onSelectSonosSpeaker,
  onClose,
  platformOverride,
}: DevicePickerProps) {
  const platform =
    platformOverride ??
    (isNativeAndroid() ? 'android-apk' : isIOSDevice() ? 'ios' : 'web');

  const [devices, setDevices] = useState<SpotifyDevice[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Android APK local Sonos discovery state
  const [sonosSpeakers, setSonosSpeakers] = useState<LocalSonosSpeaker[]>([]);
  const [sonosLoading, setSonosLoading] = useState(false);
  const [sonosError, setSonosError] = useState<string | null>(null);
  const [manualIp, setManualIp] = useState('');

  // iOS AirPlay 2 helper state
  const [airPlaySwitching, setAirPlaySwitching] = useState(false);
  const [airPlayNotice, setAirPlayNotice] = useState<string | null>(null);

  // Dedicated "Saját telefon (Spotify)" mode state
  const [phoneActivating, setPhoneActivating] = useState(false);
  const [phoneNotice, setPhoneNotice] = useState<string | null>(null);
  const [phoneError, setPhoneError] = useState<string | null>(null);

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

  const scanSonos = useCallback(async (ip?: string) => {
    setSonosLoading(true);
    setSonosError(null);
    try {
      const found = await discoverSonosSpeakers(ip);
      if (ip) {
        if (found.length === 0) {
          setSonosError(`Nem található Sonos hangszóró ezen az IP-n: ${ip}`);
        } else {
          setSonosSpeakers((prev) => {
            const byIp = new Map(prev.map((s) => [s.coordinatorIp || s.ip, s]));
            for (const s of found) byIp.set(s.coordinatorIp || s.ip, s);
            return Array.from(byIp.values());
          });
          setManualIp('');
        }
      } else {
        setSonosSpeakers(found);
      }
    } catch (err) {
      setSonosError(
        err instanceof Error
          ? err.message
          : 'Nem sikerült megkeresni a Sonos hangszórókat.'
      );
    } finally {
      setSonosLoading(false);
    }
  }, []);

  useEffect(() => {
    if (!isOpen) return;
    loadDevices();
    if (platform === 'android-apk') {
      scanSonos();
    }
    setAirPlayNotice(null);
    setPhoneNotice(null);
    setPhoneError(null);
  }, [isOpen, platform, loadDevices, scanSonos]);

  if (!isOpen) return null;

  const isSonosMode =
    devicePinMode === 'sonos-local' && Boolean(selectedSonosSpeaker);
  const isPhoneMode = !isSonosMode && devicePinMode === 'phone';
  const isAutoSelected =
    !isSonosMode && !isPhoneMode && (devicePinMode !== 'manual' || !selectedDeviceId);

  const handleActivatePhone = async () => {
    setPhoneActivating(true);
    setPhoneError(null);
    setPhoneNotice(null);
    try {
      const res = await activateThisPhonePlayback({
        preferredDeviceId: selectedDeviceId,
        allowColdLaunch: true,
      });
      if (res.status === 'ready') {
        if (onSelectPhoneMode) {
          onSelectPhoneMode(res.device);
        } else {
          onSelectDevice(res.device);
        }
        onClose();
        return;
      }
      if (res.status === 'launched') {
        onSelectPhoneMode?.(undefined);
        setPhoneNotice(
          'Megnyitottuk a Spotify-t az ébresztéshez — amint visszalépsz ide, automatikusan kapcsolódik!'
        );
        return;
      }
      setPhoneError(res.reason);
    } catch (err) {
      setPhoneError(
        err instanceof Error
          ? err.message
          : 'Nem sikerült felébreszteni a telefonod Spotify-ját.'
      );
    } finally {
      setPhoneActivating(false);
    }
  };

  const handleSwitchForAirPlay = async () => {
    setAirPlaySwitching(true);
    setAirPlayNotice(null);
    try {
      const phone = await switchToPhoneForAirPlay();
      if (!phone) {
        setAirPlayNotice(
          'Nem látszik ébren lévő iPhone/iPad a Spotifyban — nyisd meg egy pillanatra a Spotify appot, majd próbáld újra!'
        );
        return;
      }
      onSelectDevice(phone);
      onClose();
    } catch (err) {
      setAirPlayNotice(
        err instanceof Error
          ? err.message
          : 'Nem sikerült átváltani az iPhone-ra.'
      );
    } finally {
      setAirPlaySwitching(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/70 p-4 backdrop-blur-sm sm:items-center">
      <div className="max-h-[88vh] w-full max-w-md overflow-y-auto rounded-3xl border border-white/15 bg-[#18112C] p-5 shadow-2xl">
        <div className="flex items-center justify-between">
          <h3 className="text-lg font-extrabold text-white">
            Lejátszó eszköz
          </h3>
          <button
            type="button"
            onClick={onClose}
            className="rounded-full bg-white/10 p-2 text-white/70 hover:text-white"
            aria-label="Eszközválasztó bezárása"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* Dedicated 1-tap "Saját telefon (Spotify)" mode */}
        <section className="mt-3 space-y-2 rounded-2xl border border-[#1DB954]/50 bg-[#1DB954]/10 p-3.5">
          <button
            type="button"
            disabled={phoneActivating}
            onClick={handleActivatePhone}
            className="flex w-full items-center justify-between gap-3 text-left transition active:scale-[0.98] disabled:opacity-60"
          >
            <div className="flex min-w-0 items-center gap-3">
              <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-[#1DB954] text-[#0E0A1A] shadow-md">
                {phoneActivating ? (
                  <RefreshCw className="h-5 w-5 animate-spin" />
                ) : (
                  <Smartphone className="h-5 w-5" />
                )}
              </div>
              <div className="min-w-0">
                <p className="text-sm font-black text-white">
                  {phoneActivating
                    ? 'Telefon ébresztése...'
                    : 'Saját telefon (Spotify)'}
                </p>
                <p className="mt-0.5 text-[11px] leading-snug text-emerald-100/85">
                  {platform === 'android-apk'
                    ? '1 koppintással felébreszti a telefonod Spotify-ját, és lekapcsolódáskor automatikusan újracsatlakozik.'
                    : 'A saját telefonodra váltja a Spotify-t (telefon hangszóró, Bluetooth vagy AirPlay 2).'}
                </p>
              </div>
            </div>
            {isPhoneMode && !phoneActivating && (
              <span className="inline-flex shrink-0 items-center gap-1 rounded-full bg-[#1DB954] px-2.5 py-1 text-[10px] font-black text-[#0E0A1A]">
                Aktív <Check className="h-3 w-3 stroke-[3]" />
              </span>
            )}
          </button>

          {phoneNotice && (
            <p className="rounded-xl bg-[#00E5FF]/15 p-2 text-[11px] font-semibold text-cyan-100">
              {phoneNotice}
            </p>
          )}
          {phoneError && (
            <p className="rounded-xl bg-red-500/20 p-2 text-[11px] text-red-100">
              {phoneError}
            </p>
          )}
        </section>

        {/* Android APK: Direct local Wi-Fi Sonos control (bypasses Spotify 403 block) */}
        {platform === 'android-apk' && (
          <section className="mt-3 space-y-2.5 rounded-2xl border border-[#00E5FF]/40 bg-[#00E5FF]/10 p-3.5">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Wifi className="h-4 w-4 text-[#00E5FF]" />
                <p className="text-xs font-black uppercase tracking-wider text-cyan-200">
                  Helyi Sonos hangszóró (Wi-Fi)
                </p>
              </div>
              <button
                type="button"
                onClick={() => scanSonos()}
                disabled={sonosLoading}
                className="inline-flex items-center gap-1 rounded-xl bg-white/10 px-2.5 py-1 text-[11px] font-bold text-white hover:bg-white/15 disabled:opacity-50"
              >
                <RefreshCw
                  className={`h-3 w-3 ${sonosLoading ? 'animate-spin' : ''}`}
                />
                Keresés újra
              </button>
            </div>

            <p className="text-[11px] leading-relaxed text-cyan-100/90">
              A Faaaaamilyster APK közvetlenül a helyi Wi-Fi-n vezérli a Sonost —
              így megkerüli a Spotify 403 tiltását! Előfeltétel: a{' '}
              <strong>Sonos appban</strong> legyen hozzákapcsolva a Spotify fiókod.
            </p>

            {sonosError && (
              <p className="rounded-xl bg-red-500/20 p-2 text-[11px] text-red-100">
                {sonosError}
              </p>
            )}

            <div className="space-y-1.5">
              {sonosLoading && sonosSpeakers.length === 0 && (
                <p className="py-2 text-center text-xs text-cyan-100/75">
                  Sonos hangszórók keresése a helyi Wi-Fi-n...
                </p>
              )}

              {!sonosLoading && sonosSpeakers.length === 0 && (
                <p className="rounded-xl border border-dashed border-cyan-300/30 p-2.5 text-center text-[11px] text-cyan-100/75">
                  Nem sikerült automatikusan megtalálni. Próbáld a keresést újra,
                  vagy add meg lent a Sonos IP-címét!
                </p>
              )}

              {sonosSpeakers.map((speaker) => {
                const isSelected =
                  isSonosMode &&
                  (selectedSonosSpeaker?.coordinatorIp ||
                    selectedSonosSpeaker?.ip) ===
                    (speaker.coordinatorIp || speaker.ip);
                return (
                  <button
                    key={speaker.uuid || speaker.ip}
                    type="button"
                    onClick={() => {
                      onSelectSonosSpeaker?.(speaker);
                      onClose();
                    }}
                    className={`flex w-full items-center justify-between rounded-2xl border p-3 text-left transition active:scale-[0.98] ${
                      isSelected
                        ? 'border-[#00E5FF] bg-[#00E5FF]/20'
                        : 'border-white/15 bg-[#0E0A1A]/75 hover:border-[#00E5FF]/60'
                    }`}
                  >
                    <div className="flex min-w-0 items-center gap-2.5">
                      <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-[#00E5FF]/20 text-[#00E5FF]">
                        <Speaker className="h-4 w-4" />
                      </div>
                      <div className="min-w-0">
                        <p className="truncate text-sm font-bold text-white">
                          {speaker.name}
                        </p>
                        <p className="text-[11px] text-white/55">
                          Wi-Fi közvetlen • {speaker.coordinatorIp || speaker.ip}
                        </p>
                      </div>
                    </div>
                    {isSelected && (
                      <Check className="h-5 w-5 shrink-0 text-[#00E5FF]" />
                    )}
                  </button>
                );
              })}
            </div>

            <div className="flex gap-2 pt-1">
              <input
                type="text"
                inputMode="decimal"
                value={manualIp}
                onChange={(e) => setManualIp(e.target.value)}
                placeholder="Sonos IP (pl. 192.168.1.50)"
                className="min-w-0 flex-1 rounded-xl border border-white/15 bg-[#0E0A1A] px-3 py-2 text-xs text-white placeholder:text-white/35 focus:border-[#00E5FF] focus:outline-none"
              />
              <button
                type="button"
                disabled={sonosLoading || manualIp.trim().length < 7}
                onClick={() => scanSonos(manualIp.trim())}
                className="shrink-0 rounded-xl bg-[#00E5FF] px-3 py-2 text-xs font-black text-[#0E0A1A] disabled:opacity-40"
              >
                Hozzáad
              </button>
            </div>
          </section>
        )}

        {/* iOS: Guided AirPlay 2 workflow */}
        {platform === 'ios' && (
          <section className="mt-3 space-y-2.5 rounded-2xl border border-[#00E5FF]/40 bg-[#00E5FF]/10 p-3.5">
            <p className="text-xs font-black uppercase tracking-wider text-cyan-200">
              🛜 Sonos AirPlay 2 mód (iPhone / iPad)
            </p>
            <ol className="list-decimal space-y-1 pl-4 text-xs leading-relaxed text-cyan-100/95">
              <li>
                Húzd le a <strong>Vezérlőközpontot</strong> → koppints az{' '}
                <strong>AirPlay</strong> ikonra → válaszd ki a{' '}
                <strong>Sonos</strong> hangszórót.
              </li>
              <li>
                Nyomj az alábbi gombra, hogy a Spotify az{' '}
                <strong>iPhone-on</strong> szóljon (így az AirPlay 2 átküldi
                Sonosra, és nincs 403 tiltás!).
              </li>
            </ol>
            <button
              type="button"
              disabled={airPlaySwitching}
              onClick={handleSwitchForAirPlay}
              className="flex w-full items-center justify-center gap-2 rounded-2xl bg-[#00E5FF] py-2.5 text-xs font-black text-[#0E0A1A] shadow-lg active:scale-[0.98] disabled:opacity-50"
            >
              <Smartphone className="h-4 w-4" />
              {airPlaySwitching
                ? 'Átváltás folyamatban...'
                : '📱 Váltás az iPhone-ra (AirPlay 2-höz)'}
            </button>
            {airPlayNotice && (
              <div className="space-y-2 rounded-xl bg-amber-500/20 p-2.5 text-[11px] text-amber-100">
                <p>{airPlayNotice}</p>
                <button
                  type="button"
                  onClick={openSpotifyAppDeepLink}
                  className="inline-flex items-center gap-1 rounded-lg bg-[#1DB954] px-2.5 py-1 text-[11px] font-bold text-black"
                >
                  <ExternalLink className="h-3 w-3" />
                  Spotify megnyitása
                </button>
              </div>
            )}
          </section>
        )}

        {/* Desktop / Android Browser info */}
        {platform === 'web' && (
          <p className="mt-3 rounded-2xl border border-amber-400/35 bg-amber-500/10 p-3 text-xs leading-relaxed text-amber-100">
            🔊 <strong>Sonos megjegyzés:</strong> a Spotify Web API minden külső
            appnál letiltja a közvetlen Sonos vezérlést (<code>403</code>).
            Sonoshoz használd a <strong>Faaaaamilyster Android APK-t</strong>{' '}
            (beépített Wi-Fi Sonos vezérléssel), <strong>iPhone AirPlay 2-t</strong>{' '}
            vagy <strong>Bluetooth-t</strong>!
          </p>
        )}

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
                Bluetooth hangszóróhoz, telefonhoz és géphez ajánlott
              </p>
            </div>
          </div>
          {isAutoSelected && (
            <Check className="h-5 w-5 shrink-0 text-[#1DB954]" />
          )}
        </button>

        <div className="mt-4 flex items-center justify-between">
          <span className="text-xs font-semibold uppercase tracking-wider text-white/50">
            Spotify Connect eszközök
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
              <p>Nincs aktív Spotify Connect eszköz a listában.</p>
              <p className="mt-1 text-xs text-white/50">
                Nyisd meg a Spotify appot a telefonodon, majd nyomj a Frissítésre!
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
              !isAutoSelected &&
              !isSonosMode &&
              selectedDeviceId === device.id;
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
                    : device.is_restricted
                      ? 'border-amber-400/25 bg-amber-500/5 hover:bg-amber-500/10'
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
                          Spotify API tiltja — használd a Sonos Wi-Fi / AirPlay 2 módot
                        </span>
                      )}
                    </p>
                  </div>
                </div>
                {isSelected && (
                  <Check className="h-5 w-5 shrink-0 text-[#1DB954]" />
                )}
              </button>
            );
          })}
        </div>
      </div>
    </div>
  );
}
