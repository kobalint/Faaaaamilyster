package hu.family.faaaaamilyster;

import android.content.ComponentName;
import android.content.Context;
import android.content.Intent;
import android.content.pm.PackageManager;
import android.content.pm.ResolveInfo;
import android.net.Uri;
import android.os.Handler;
import android.os.Looper;
import android.view.KeyEvent;

import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

import java.util.List;

/**
 * Native helper for waking and activating the Spotify app on the user's own
 * Android phone without manually toggling Play/Pause inside Spotify.
 */
@CapacitorPlugin(name = "PhoneSpotify")
public class PhoneSpotifyPlugin extends Plugin {
    private static final String SPOTIFY_PKG = "com.spotify.music";
    private static final String FALLBACK_MEDIA_RECEIVER =
        "com.spotify.music.internal.receiver.MediaButtonReceiver";

    private final Handler handler = new Handler(Looper.getMainLooper());

    private boolean checkSpotifyInstalled(Context context) {
        try {
            context.getPackageManager().getPackageInfo(SPOTIFY_PKG, 0);
            return true;
        } catch (PackageManager.NameNotFoundException e) {
            return false;
        }
    }

    private ComponentName resolveMediaButtonReceiver(Context context) {
        try {
            Intent queryIntent = new Intent(Intent.ACTION_MEDIA_BUTTON);
            queryIntent.setPackage(SPOTIFY_PKG);
            List<ResolveInfo> receivers = context
                .getPackageManager()
                .queryBroadcastReceivers(queryIntent, 0);
            if (receivers != null && !receivers.isEmpty() && receivers.get(0).activityInfo != null) {
                return new ComponentName(
                    receivers.get(0).activityInfo.packageName,
                    receivers.get(0).activityInfo.name
                );
            }
        } catch (Exception ignored) {
            // Fall back to known receiver below
        }
        return new ComponentName(SPOTIFY_PKG, FALLBACK_MEDIA_RECEIVER);
    }

    private void sendMediaKey(Context context, ComponentName receiver, int keyCode) {
        try {
            Intent downIntent = new Intent(Intent.ACTION_MEDIA_BUTTON);
            downIntent.setComponent(receiver);
            downIntent.putExtra(
                Intent.EXTRA_KEY_EVENT,
                new KeyEvent(KeyEvent.ACTION_DOWN, keyCode)
            );
            context.sendBroadcast(downIntent);

            Intent upIntent = new Intent(Intent.ACTION_MEDIA_BUTTON);
            upIntent.setComponent(receiver);
            upIntent.putExtra(
                Intent.EXTRA_KEY_EVENT,
                new KeyEvent(KeyEvent.ACTION_UP, keyCode)
            );
            context.sendBroadcast(upIntent);
        } catch (Exception ignored) {
            // Best-effort wake broadcast
        }
    }

    @PluginMethod
    public void isSpotifyInstalled(PluginCall call) {
        JSObject result = new JSObject();
        result.put("installed", checkSpotifyInstalled(getContext()));
        call.resolve(result);
    }

    @PluginMethod
    public void wakeBackground(PluginCall call) {
        Context context = getContext();
        boolean installed = checkSpotifyInstalled(context);
        if (!installed) {
            JSObject result = new JSObject();
            result.put("installed", false);
            result.put("attempted", false);
            call.resolve(result);
            return;
        }

        ComponentName receiver = resolveMediaButtonReceiver(context);
        sendMediaKey(context, receiver, KeyEvent.KEYCODE_MEDIA_PLAY);
        handler.postDelayed(
            () -> sendMediaKey(context, receiver, KeyEvent.KEYCODE_MEDIA_PAUSE),
            250
        );

        JSObject result = new JSObject();
        result.put("installed", true);
        result.put("attempted", true);
        call.resolve(result);
    }

    @PluginMethod
    public void launchAndWakeSpotify(PluginCall call) {
        Context context = getContext();
        boolean installed = checkSpotifyInstalled(context);
        Intent launchIntent = context.getPackageManager().getLaunchIntentForPackage(SPOTIFY_PKG);
        if (launchIntent == null) {
            launchIntent = new Intent(Intent.ACTION_VIEW, Uri.parse("spotify:"));
        }
        launchIntent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);

        boolean launched = false;
        try {
            context.startActivity(launchIntent);
            launched = true;
        } catch (Exception ignored) {
            launched = false;
        }

        if (launched && installed) {
            ComponentName receiver = resolveMediaButtonReceiver(context);
            handler.postDelayed(
                () -> sendMediaKey(context, receiver, KeyEvent.KEYCODE_MEDIA_PLAY),
                1100
            );
            handler.postDelayed(
                () -> sendMediaKey(context, receiver, KeyEvent.KEYCODE_MEDIA_PAUSE),
                1350
            );
            handler.postDelayed(() -> {
                try {
                    Intent returnIntent = new Intent(context, MainActivity.class);
                    returnIntent.addFlags(
                        Intent.FLAG_ACTIVITY_NEW_TASK
                            | Intent.FLAG_ACTIVITY_REORDER_TO_FRONT
                            | Intent.FLAG_ACTIVITY_SINGLE_TOP
                    );
                    context.startActivity(returnIntent);
                } catch (Exception ignored) {
                    // Android may block background activity start; user can switch back manually
                }
            }, 1650);
        }

        JSObject result = new JSObject();
        result.put("launched", launched);
        call.resolve(result);
    }
}
