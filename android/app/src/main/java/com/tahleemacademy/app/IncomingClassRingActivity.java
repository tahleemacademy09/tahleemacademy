package com.tahleemacademy.app;

import android.app.KeyguardManager;
import android.app.NotificationManager;
import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;
import android.content.IntentFilter;
import android.graphics.Color;
import android.graphics.Typeface;
import android.graphics.drawable.GradientDrawable;
import android.media.AudioAttributes;
import android.media.Ringtone;
import android.media.RingtoneManager;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.os.Handler;
import android.os.Looper;
import android.os.VibrationEffect;
import android.os.Vibrator;
import android.view.Gravity;
import android.view.Window;
import android.view.WindowManager;
import android.widget.LinearLayout;
import android.widget.TextView;

import androidx.appcompat.app.AppCompatActivity;
import androidx.core.content.ContextCompat;

public class IncomingClassRingActivity extends AppCompatActivity {

    public static final String ACTION_STOP_RING = "com.tahleemacademy.app.STOP_RING";
    private static final long RING_TIMEOUT_MS = 60_000L;

    private Ringtone ringtone;
    private Vibrator vibrator;
    private final Handler ringHandler = new Handler(Looper.getMainLooper());
    private boolean ringing = false;
    private boolean receiverRegistered = false;
    private int notificationId = -1;

    private final BroadcastReceiver stopReceiver = new BroadcastReceiver() {
        @Override public void onReceive(Context context, Intent intent) {
            stopRinging();
            finish();
        }
    };

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        prepareLockScreen();
        notificationId = getIntent().getIntExtra("notification_id", -1);
        ContextCompat.registerReceiver(
            this, stopReceiver, new IntentFilter(ACTION_STOP_RING),
            ContextCompat.RECEIVER_NOT_EXPORTED
        );
        receiverRegistered = true;
        setContentView(buildLayout());
        startRinging();
        ringHandler.postDelayed(timeoutRunnable, RING_TIMEOUT_MS);
    }

    private void prepareLockScreen() {
        Window window = getWindow();
        window.addFlags(
            WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON |
            WindowManager.LayoutParams.FLAG_SHOW_WHEN_LOCKED |
            WindowManager.LayoutParams.FLAG_TURN_SCREEN_ON
        );
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O_MR1) {
            setShowWhenLocked(true);
            setTurnScreenOn(true);
            KeyguardManager km = (KeyguardManager) getSystemService(KEYGUARD_SERVICE);
            if (km != null) km.requestDismissKeyguard(this, null);
        } else {
            window.addFlags(WindowManager.LayoutParams.FLAG_DISMISS_KEYGUARD);
        }
        window.setStatusBarColor(Color.rgb(7, 35, 29));
        window.setNavigationBarColor(Color.rgb(7, 35, 29));
    }

    private int dp(float value) {
        return (int) (value * getResources().getDisplayMetrics().density + 0.5f);
    }

    private GradientDrawable rounded(int color, int radiusDp) {
        GradientDrawable shape = new GradientDrawable();
        shape.setColor(color);
        shape.setCornerRadius(dp(radiusDp));
        return shape;
    }

    private TextView text(String value, int sizeSp, int color, boolean bold) {
        TextView view = new TextView(this);
        view.setText(value);
        view.setTextSize(sizeSp);
        view.setTextColor(color);
        view.setGravity(Gravity.CENTER);
        if (bold) view.setTypeface(Typeface.DEFAULT, Typeface.BOLD);
        return view;
    }

    private LinearLayout.LayoutParams params(int width, int height) {
        return new LinearLayout.LayoutParams(width < 0 ? width : dp(width), height < 0 ? height : dp(height));
    }

    private LinearLayout buildLayout() {
        String title = getIntent().getStringExtra("title");
        String message = getIntent().getStringExtra("message");

        LinearLayout root = new LinearLayout(this);
        root.setOrientation(LinearLayout.VERTICAL);
        root.setGravity(Gravity.CENTER_HORIZONTAL);
        root.setPadding(dp(28), dp(38), dp(28), dp(34));
        root.setBackgroundColor(Color.rgb(7, 35, 29));

        TextView brand = text("TAHLEEM ACADEMY", 13, Color.rgb(215, 185, 105), true);
        brand.setLetterSpacing(0.12f);
        root.addView(brand, params(-1, 32));

        LinearLayout avatar = new LinearLayout(this);
        avatar.setGravity(Gravity.CENTER);
        avatar.setBackground(rounded(Color.rgb(26, 83, 65), 100));
        TextView phone = text("☎", 48, Color.WHITE, true);
        avatar.addView(phone, params(112, 112));
        LinearLayout.LayoutParams avatarParams = params(112, 112);
        avatarParams.topMargin = dp(54);
        root.addView(avatar, avatarParams);

        TextView incoming = text("INCOMING CLASS CALL", 12, Color.rgb(194, 211, 202), true);
        incoming.setLetterSpacing(0.08f);
        LinearLayout.LayoutParams incomingParams = params(-1, 30);
        incomingParams.topMargin = dp(34);
        root.addView(incoming, incomingParams);

        TextView titleView = text(title != null ? title : "Live class", 27, Color.WHITE, true);
        titleView.setMaxLines(2);
        LinearLayout.LayoutParams titleParams = params(-1, -2);
        titleParams.topMargin = dp(10);
        root.addView(titleView, titleParams);

        if (message != null && !message.isEmpty()) {
            TextView msgView = text(message, 15, Color.rgb(194, 211, 202), false);
            msgView.setMaxLines(3);
            LinearLayout.LayoutParams msgParams = params(-1, -2);
            msgParams.topMargin = dp(12);
            root.addView(msgView, msgParams);
        }

        TextView hint = text("Your teacher is inviting you to join", 13, Color.rgb(160, 184, 170), false);
        LinearLayout.LayoutParams hintParams = params(-1, 40);
        hintParams.topMargin = dp(8);
        root.addView(hint, hintParams);

        LinearLayout spacer = new LinearLayout(this);
        root.addView(spacer, new LinearLayout.LayoutParams(1, 0, 1f));

        LinearLayout actions = new LinearLayout(this);
        actions.setGravity(Gravity.CENTER);
        actions.setOrientation(LinearLayout.HORIZONTAL);

        LinearLayout declineColumn = actionColumn("Decline", "✕", Color.rgb(211, 59, 67), () -> closeCall());
        LinearLayout acceptColumn = actionColumn("Accept", "☎", Color.rgb(34, 166, 91), () -> acceptCall());

        LinearLayout.LayoutParams actionParams = new LinearLayout.LayoutParams(0, -2, 1f);
        actions.addView(declineColumn, actionParams);
        actions.addView(acceptColumn, new LinearLayout.LayoutParams(0, -2, 1f));
        root.addView(actions, params(-1, 126));

        TextView footer = text("Tahleem Academy · Live classroom", 12, Color.rgb(160, 184, 170), false);
        LinearLayout.LayoutParams footerParams = params(-1, 28);
        footerParams.topMargin = dp(12);
        root.addView(footer, footerParams);

        return root;
    }

    private LinearLayout actionColumn(String label, String symbol, int color, Runnable action) {
        LinearLayout column = new LinearLayout(this);
        column.setOrientation(LinearLayout.VERTICAL);
        column.setGravity(Gravity.CENTER);

        TextView button = text(symbol, 30, Color.WHITE, true);
        button.setBackground(rounded(color, 100));
        button.setElevation(dp(5));
        button.setOnClickListener(v -> action.run());
        column.addView(button, params(68, 68));

        TextView caption = text(label, 14, Color.WHITE, true);
        LinearLayout.LayoutParams captionParams = params(-1, 36);
        captionParams.topMargin = dp(8);
        column.addView(caption, captionParams);
        return column;
    }

    private void acceptCall() {
        stopRinging();
        cancelRingNotification();
        openClass();
    }

    private void closeCall() {
        stopRinging();
        cancelRingNotification();
        finish();
    }

    private void cancelRingNotification() {
        if (notificationId < 0) return;
        NotificationManager nm = (NotificationManager) getSystemService(Context.NOTIFICATION_SERVICE);
        if (nm != null) nm.cancel(notificationId);
    }

    private void openClass() {
        String path = getIntent().getStringExtra("path");
        if (path == null || path.isEmpty()) path = "/";
        Uri deepLink = Uri.parse("tahleemacademy://ring" + path);
        Intent intent = new Intent(Intent.ACTION_VIEW, deepLink, this, MainActivity.class);
        intent.setFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_CLEAR_TOP | Intent.FLAG_ACTIVITY_SINGLE_TOP);
        startActivity(intent);
        finish();
    }

    private void startRinging() {
        ringing = true;
        try {
            Uri ringUri = RingtoneManager.getActualDefaultRingtoneUri(this, RingtoneManager.TYPE_RINGTONE);
            if (ringUri == null) ringUri = RingtoneManager.getDefaultUri(RingtoneManager.TYPE_RINGTONE);
            ringtone = RingtoneManager.getRingtone(this, ringUri);
            if (ringtone != null) {
                ringtone.setAudioAttributes(new AudioAttributes.Builder()
                    .setUsage(AudioAttributes.USAGE_NOTIFICATION_RINGTONE)
                    .setContentType(AudioAttributes.CONTENT_TYPE_SONIFICATION)
                    .build());
            }
        } catch (Exception ignored) {}

        vibrator = (Vibrator) getSystemService(VIBRATOR_SERVICE);
        long[] pattern = {0, 500, 250, 500, 1200};
        if (vibrator != null) {
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
                vibrator.vibrate(VibrationEffect.createWaveform(pattern, 0));
            } else {
                vibrator.vibrate(pattern, 0);
            }
        }
        ringHandler.post(ringLoopRunnable);
    }

    private final Runnable ringLoopRunnable = new Runnable() {
        @Override public void run() {
            if (!ringing || ringtone == null) return;
            if (!ringtone.isPlaying()) ringtone.play();
            ringHandler.postDelayed(this, 2600);
        }
    };

    private final Runnable timeoutRunnable = () -> closeCall();

    private void stopRinging() {
        ringing = false;
        ringHandler.removeCallbacks(ringLoopRunnable);
        ringHandler.removeCallbacks(timeoutRunnable);
        if (ringtone != null) {
            try { ringtone.stop(); } catch (Exception ignored) {}
        }
        if (vibrator != null) vibrator.cancel();
    }

    @Override
    protected void onDestroy() {
        stopRinging();
        if (receiverRegistered) {
            try { unregisterReceiver(stopReceiver); } catch (Exception ignored) {}
            receiverRegistered = false;
        }
        super.onDestroy();
    }
}
