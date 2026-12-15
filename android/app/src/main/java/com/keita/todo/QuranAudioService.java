package com.keita.todo;

import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.app.Service;
import android.content.Context;
import android.content.Intent;
import android.content.pm.ServiceInfo;
import android.os.Build;
import android.os.IBinder;
import android.os.PowerManager;
import android.support.v4.media.MediaMetadataCompat;
import android.support.v4.media.session.MediaSessionCompat;
import android.support.v4.media.session.PlaybackStateCompat;
import androidx.core.app.NotificationCompat;
import androidx.core.app.ServiceCompat;
import androidx.core.content.ContextCompat;

/**
 * Service de premier plan « lecture multimédia » : il empêche Android de couper l'appli pendant
 * l'écoute du Coran et expose une session multimédia (écran verrouillé, notification, casque).
 * Le son lui-même est joué par la page web.
 */
public class QuranAudioService extends Service {

    static final String CHANNEL = "coran_audio";
    static final int NOTIF_ID = 4242;

    static QuranAudioService running;
    static String title = "Coran";
    static String subtitle = "";
    static boolean playing = false;

    private MediaSessionCompat session;
    private PowerManager.WakeLock wakeLock;

    static void update(Context ctx, String t, String s, boolean p) {
        title = t;
        subtitle = s;
        playing = p;
        if (running != null) {
            running.refresh();
        } else {
            ContextCompat.startForegroundService(ctx, new Intent(ctx, QuranAudioService.class));
        }
    }

    static void stop(Context ctx) {
        playing = false;
        if (running != null) running.stopSelf();
    }

    @Override
    public void onCreate() {
        super.onCreate();
        running = this;
        if (Build.VERSION.SDK_INT >= 26) {
            NotificationChannel ch = new NotificationChannel(CHANNEL, "Écoute du Coran", NotificationManager.IMPORTANCE_LOW);
            ch.setShowBadge(false);
            getSystemService(NotificationManager.class).createNotificationChannel(ch);
        }
        session = new MediaSessionCompat(this, "Coran");
        session.setCallback(new MediaSessionCompat.Callback() {
            @Override public void onPlay() { QuranAudioPlugin.emit("play"); }
            @Override public void onPause() { QuranAudioPlugin.emit("pause"); }
            @Override public void onSkipToNext() { QuranAudioPlugin.emit("next"); }
            @Override public void onSkipToPrevious() { QuranAudioPlugin.emit("prev"); }
            @Override public void onStop() { QuranAudioPlugin.emit("stop"); }
        });
        session.setActive(true);
        PowerManager pm = (PowerManager) getSystemService(POWER_SERVICE);
        wakeLock = pm.newWakeLock(PowerManager.PARTIAL_WAKE_LOCK, "MesTaches:coran");
        wakeLock.setReferenceCounted(false);
    }

    @Override
    public int onStartCommand(Intent intent, int flags, int startId) {
        String a = intent != null ? intent.getAction() : null;
        if (a != null && a.startsWith("coran.")) {
            String action = a.substring(6);
            QuranAudioPlugin.emit(action);
            if (action.equals("stop")) {
                playing = false;
                stopSelf();
                return START_NOT_STICKY;
            }
        }
        refresh();
        return START_NOT_STICKY;
    }

    private PendingIntent action(String name, int code) {
        Intent i = new Intent(this, QuranAudioService.class).setAction("coran." + name);
        return PendingIntent.getService(this, code, i, PendingIntent.FLAG_IMMUTABLE | PendingIntent.FLAG_UPDATE_CURRENT);
    }

    void refresh() {
        session.setMetadata(new MediaMetadataCompat.Builder()
            .putString(MediaMetadataCompat.METADATA_KEY_TITLE, title)
            .putString(MediaMetadataCompat.METADATA_KEY_ARTIST, subtitle)
            .putString(MediaMetadataCompat.METADATA_KEY_ALBUM, "Coran")
            .build());
        session.setPlaybackState(new PlaybackStateCompat.Builder()
            .setActions(PlaybackStateCompat.ACTION_PLAY | PlaybackStateCompat.ACTION_PAUSE | PlaybackStateCompat.ACTION_PLAY_PAUSE
                | PlaybackStateCompat.ACTION_SKIP_TO_NEXT | PlaybackStateCompat.ACTION_SKIP_TO_PREVIOUS | PlaybackStateCompat.ACTION_STOP)
            .setState(playing ? PlaybackStateCompat.STATE_PLAYING : PlaybackStateCompat.STATE_PAUSED, PlaybackStateCompat.PLAYBACK_POSITION_UNKNOWN, 1f)
            .build());

        Intent open = new Intent(this, MainActivity.class).setFlags(Intent.FLAG_ACTIVITY_SINGLE_TOP);
        PendingIntent content = PendingIntent.getActivity(this, 0, open, PendingIntent.FLAG_IMMUTABLE | PendingIntent.FLAG_UPDATE_CURRENT);

        Notification n = new NotificationCompat.Builder(this, CHANNEL)
            .setSmallIcon(android.R.drawable.ic_media_play)
            .setContentTitle(title)
            .setContentText(subtitle)
            .setContentIntent(content)
            .setDeleteIntent(action("stop", 5))
            .setOnlyAlertOnce(true)
            .setShowWhen(false)
            .setOngoing(playing)
            .setVisibility(NotificationCompat.VISIBILITY_PUBLIC)
            .setCategory(NotificationCompat.CATEGORY_TRANSPORT)
            .addAction(android.R.drawable.ic_media_previous, "Précédent", action("prev", 1))
            .addAction(playing ? android.R.drawable.ic_media_pause : android.R.drawable.ic_media_play, playing ? "Pause" : "Lecture", action(playing ? "pause" : "play", 2))
            .addAction(android.R.drawable.ic_media_next, "Suivant", action("next", 3))
            .addAction(android.R.drawable.ic_menu_close_clear_cancel, "Arrêter", action("stop", 4))
            .setStyle(new androidx.media.app.NotificationCompat.MediaStyle()
                .setMediaSession(session.getSessionToken())
                .setShowActionsInCompactView(0, 1, 2))
            .build();

        int type = Build.VERSION.SDK_INT >= 29 ? ServiceInfo.FOREGROUND_SERVICE_TYPE_MEDIA_PLAYBACK : 0;
        ServiceCompat.startForeground(this, NOTIF_ID, n, type);

        if (playing) wakeLock.acquire(3 * 60 * 60 * 1000L);
        else if (wakeLock.isHeld()) wakeLock.release();
    }

    @Override
    public void onDestroy() {
        running = null;
        if (wakeLock != null && wakeLock.isHeld()) wakeLock.release();
        if (session != null) {
            session.setActive(false);
            session.release();
        }
        ServiceCompat.stopForeground(this, ServiceCompat.STOP_FOREGROUND_REMOVE);
        super.onDestroy();
    }

    @Override
    public IBinder onBind(Intent intent) {
        return null;
    }
}
