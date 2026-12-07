import { Capacitor } from '@capacitor/core';
import { Haptics, ImpactStyle, NotificationType } from '@capacitor/haptics';

export async function impactLight(): Promise<void> {
  if (!Capacitor.isNativePlatform()) return;
  try {
    await Haptics.impact({ style: ImpactStyle.Light });
  } catch {
    // Ignore on unsupported devices
  }
}

export async function impactMedium(): Promise<void> {
  if (!Capacitor.isNativePlatform()) return;
  try {
    await Haptics.impact({ style: ImpactStyle.Medium });
  } catch {
    // Ignore on unsupported devices
  }
}

export async function notifySuccess(): Promise<void> {
  if (!Capacitor.isNativePlatform()) return;
  try {
    await Haptics.notification({ type: NotificationType.Success });
  } catch {
    // Ignore on unsupported devices
  }
}

export async function notifyError(): Promise<void> {
  if (!Capacitor.isNativePlatform()) return;
  try {
    await Haptics.notification({ type: NotificationType.Error });
  } catch {
    // Ignore on unsupported devices
  }
}

/**
 * Triggers a clear double vibration burst when the current player's turn begins.
 */
export async function vibrateYourTurn(): Promise<void> {
  if (Capacitor.isNativePlatform()) {
    try {
      await Haptics.vibrate({ duration: 180 });
      await new Promise((resolve) => window.setTimeout(resolve, 120));
      await Haptics.vibrate({ duration: 240 });
    } catch {
      // Ignore on unsupported devices
    }
    return;
  }

  if (typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') {
    try {
      navigator.vibrate([150, 90, 220]);
    } catch {
      // Ignore on browsers that block vibrate without user activation
    }
  }
}
