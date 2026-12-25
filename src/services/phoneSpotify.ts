import { registerPlugin } from '@capacitor/core';
import { isNativeAndroid } from './sonosLocal';

interface PhoneSpotifyPluginInterface {
  isSpotifyInstalled(): Promise<{ installed: boolean }>;
  wakeBackground(): Promise<{ installed: boolean; attempted: boolean }>;
  launchAndWakeSpotify(): Promise<{ launched: boolean }>;
}

const PhoneSpotify = registerPlugin<PhoneSpotifyPluginInterface>('PhoneSpotify');

/**
 * Attempts to silently wake a sleeping Spotify app in the background on native
 * Android APK without switching away from Faaaaamilyster.
 */
export async function wakePhoneSpotifyBackground(): Promise<boolean> {
  if (!isNativeAndroid()) return false;
  try {
    const res = await PhoneSpotify.wakeBackground();
    return Boolean(res?.attempted);
  } catch {
    return false;
  }
}

/**
 * Cold-starts Spotify on the user's phone to register Spotify Connect, sends a
 * Play -> Pause wake pulse on Android APK, and attempts to return to the app.
 * On web/iOS, opens the `spotify:` deep-link so the user can bounce right back.
 */
export async function launchPhoneSpotifyForWake(): Promise<boolean> {
  if (isNativeAndroid()) {
    try {
      const res = await PhoneSpotify.launchAndWakeSpotify();
      return Boolean(res?.launched);
    } catch {
      if (typeof window !== 'undefined') {
        window.location.href = 'spotify:';
        return true;
      }
      return false;
    }
  }
  if (typeof window !== 'undefined') {
    window.location.href = 'spotify:';
    return true;
  }
  return false;
}
