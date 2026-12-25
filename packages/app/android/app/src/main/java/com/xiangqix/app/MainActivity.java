package com.xiangqix.app;

import android.content.ClipData;
import android.content.ClipboardManager;
import android.content.ContentResolver;
import android.content.ContentValues;
import android.content.Context;
import android.content.Intent;
import android.graphics.Bitmap;
import android.graphics.BitmapFactory;
import android.graphics.Color;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.os.Environment;
import android.os.VibrationEffect;
import android.os.Vibrator;
import android.os.VibratorManager;
import android.provider.MediaStore;
import android.media.AudioAttributes;
import android.speech.tts.TextToSpeech;
import android.speech.tts.UtteranceProgressListener;
import android.util.Base64;
import android.view.View;
import android.view.WindowManager;
import android.webkit.JavascriptInterface;
import android.webkit.WebView;
import android.widget.Toast;
import androidx.activity.OnBackPressedCallback;
import androidx.core.graphics.Insets;
import androidx.core.view.ViewCompat;
import androidx.core.view.WindowCompat;
import androidx.core.view.WindowInsetsCompat;
import androidx.core.view.WindowInsetsControllerCompat;
import com.getcapacitor.BridgeActivity;
import java.io.OutputStream;
import java.util.Locale;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.atomic.AtomicLong;
import java.util.regex.Pattern;
import org.json.JSONObject;

public class MainActivity extends BridgeActivity {
    private static final int DARK_CANVAS_COLOR = Color.parseColor("#15110E");
    private static final Pattern VALID_REQ_ID = Pattern.compile("^[A-Za-z0-9_-]{1,64}$");
    private final ExecutorService ioExecutor = Executors.newSingleThreadExecutor();
    private TextToSpeech textToSpeech;
    private volatile boolean ttsReady = false;
    private volatile String pendingTtsText = null;
    private volatile boolean pendingTtsInterrupt = true;
    private volatile String activeUtteranceId = null;
    private final AtomicLong utteranceSeq = new AtomicLong(0);
    private long lastBackPressMs = 0L;

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);

        // 对齐默认深色画布 #15110E，并适配 Android 15/16 (targetSdk 36) 强制 Edge-to-Edge 系统栏避让
        getWindow().getDecorView().setBackgroundColor(DARK_CANVAS_COLOR);
        getWindow().setStatusBarColor(DARK_CANVAS_COLOR);
        getWindow().setNavigationBarColor(DARK_CANVAS_COLOR);

        WindowInsetsControllerCompat insetsController =
                WindowCompat.getInsetsController(getWindow(), getWindow().getDecorView());
        if (insetsController != null) {
            insetsController.setAppearanceLightStatusBars(false);
            insetsController.setAppearanceLightNavigationBars(false);
        }

        View content = findViewById(android.R.id.content);
        if (content != null) {
            ViewCompat.setOnApplyWindowInsetsListener(content, (v, windowInsets) -> {
                Insets bars = windowInsets.getInsets(
                        WindowInsetsCompat.Type.systemBars() | WindowInsetsCompat.Type.displayCutout()
                );
                v.setPadding(bars.left, bars.top, bars.right, bars.bottom);
                return WindowInsetsCompat.CONSUMED;
            });
            ViewCompat.requestApplyInsets(content);
        }

        // 挂载原生桥接 JS 接口（与 platformBridge.ts ensureNativeBridge 配合），并锁定字体缩放与禁用边缘拉伸变形
        WebView webView = getBridge() != null ? getBridge().getWebView() : null;
        if (webView != null) {
            webView.addJavascriptInterface(new XiangqiAndroidBridge(), "__xiangqiAndroidBridge");
            webView.setOverScrollMode(View.OVER_SCROLL_NEVER);
            webView.setHapticFeedbackEnabled(true);
            try {
                webView.getSettings().setTextZoom(100);
            } catch (Exception ignored) {
                // ignore WebSettings errors on OEM WebViews
            }
        }

        // 拦截 Android 系统返回键/侧滑手势：
        // 1) 优先回退 WebView 历史栈；2) 根页采用 2 秒双击退出防误触，避免左路提车误滑直接退出对局
        getOnBackPressedDispatcher().addCallback(this, new OnBackPressedCallback(true) {
            @Override
            public void handleOnBackPressed() {
                WebView wv = getBridge() != null ? getBridge().getWebView() : null;
                if (wv != null && wv.canGoBack()) {
                    wv.goBack();
                    return;
                }
                long now = System.currentTimeMillis();
                if (now - lastBackPressMs <= 2000L) {
                    finish();
                    return;
                }
                lastBackPressMs = now;
                Toast.makeText(MainActivity.this, "再按一次退出象棋X", Toast.LENGTH_SHORT).show();
            }
        });
    }

    @Override
    public void onPause() {
        // 锁屏/切后台时原生层直接止音，避免依赖已被冻结的 WebView JS 回调
        stopChineseSpeech();
        super.onPause();
    }

    @Override
    public void onDestroy() {
        ioExecutor.shutdownNow();
        pendingTtsText = null;
        activeUtteranceId = null;
        if (textToSpeech != null) {
            try {
                textToSpeech.stop();
                textToSpeech.shutdown();
            } catch (Exception ignored) {
                // ignore
            }
            textToSpeech = null;
            ttsReady = false;
        }
        try {
            getWindow().clearFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
        } catch (Exception ignored) {
            // ignore
        }
        super.onDestroy();
    }

    private void resolveJsBool(final String reqId, final boolean ok) {
        if (reqId == null || !VALID_REQ_ID.matcher(reqId).matches()) {
            return;
        }
        final String js = "window.__xqNativeResolve && window.__xqNativeResolve("
                + JSONObject.quote(reqId) + ", " + (ok ? "true" : "false") + ");";
        runOnUiThread(() -> {
            WebView wv = getBridge() != null ? getBridge().getWebView() : null;
            if (wv != null) {
                wv.evaluateJavascript(js, null);
            }
        });
    }

    private void resolveJsString(final String reqId, final String value) {
        if (reqId == null || !VALID_REQ_ID.matcher(reqId).matches()) {
            return;
        }
        final String js = "window.__xqNativeResolve && window.__xqNativeResolve("
                + JSONObject.quote(reqId) + ", " + JSONObject.quote(value != null ? value : "") + ");";
        runOnUiThread(() -> {
            WebView wv = getBridge() != null ? getBridge().getWebView() : null;
            if (wv != null) {
                wv.evaluateJavascript(js, null);
            }
        });
    }

    private Vibrator getAppVibrator() {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
            VibratorManager vm = (VibratorManager) getSystemService(Context.VIBRATOR_MANAGER_SERVICE);
            return vm != null ? vm.getDefaultVibrator() : null;
        }
        return (Vibrator) getSystemService(Context.VIBRATOR_SERVICE);
    }

    private void performHaptic(String style) {
        try {
            Vibrator vibrator = getAppVibrator();
            if (vibrator == null || !vibrator.hasVibrator()) return;
            if ("selection".equals(style)) {
                if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
                    vibrator.vibrate(VibrationEffect.createPredefined(VibrationEffect.EFFECT_TICK));
                } else if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
                    vibrator.vibrate(VibrationEffect.createOneShot(6L, 70));
                } else {
                    vibrator.vibrate(6L);
                }
                return;
            }
            if ("error".equals(style)) {
                long[] timings = new long[] {0L, 14L, 32L, 18L};
                if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
                    vibrator.vibrate(VibrationEffect.createWaveform(timings, new int[] {0, 150, 0, 180}, -1));
                } else {
                    vibrator.vibrate(timings, -1);
                }
                return;
            }
            long durationMs = "heavy".equals(style) ? 28L : ("medium".equals(style) ? 16L : 8L);
            int amplitude = "heavy".equals(style) ? 220 : ("medium".equals(style) ? 140 : 80);
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
                vibrator.vibrate(VibrationEffect.createOneShot(durationMs, amplitude));
            } else {
                vibrator.vibrate(durationMs);
            }
        } catch (Exception ignored) {
            // ignore vibrator unavailable errors
        }
    }

    private boolean savePngToGallery(String rawBase64, String filename, String title) {
        try {
            if (rawBase64 == null || rawBase64.isEmpty()) return false;
            int comma = rawBase64.indexOf(',');
            String clean = comma >= 0 ? rawBase64.substring(comma + 1) : rawBase64;
            byte[] bytes = Base64.decode(clean, Base64.DEFAULT);
            if (bytes == null || bytes.length == 0) return false;

            String safeName = (filename != null && !filename.trim().isEmpty())
                    ? filename.replaceAll("[^A-Za-z0-9._-]", "_")
                    : ("xiangqix_" + System.currentTimeMillis() + ".png");
            if (!safeName.toLowerCase().endsWith(".png")) {
                safeName = safeName + ".png";
            }

            ContentResolver resolver = getContentResolver();
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
                ContentValues values = new ContentValues();
                values.put(MediaStore.Images.Media.DISPLAY_NAME, safeName);
                values.put(MediaStore.Images.Media.MIME_TYPE, "image/png");
                values.put(MediaStore.Images.Media.RELATIVE_PATH, Environment.DIRECTORY_PICTURES + "/XiangqiX");
                values.put(MediaStore.Images.Media.IS_PENDING, 1);

                Uri uri = resolver.insert(MediaStore.Images.Media.EXTERNAL_CONTENT_URI, values);
                if (uri == null) return false;
                try (OutputStream out = resolver.openOutputStream(uri)) {
                    if (out == null) {
                        resolver.delete(uri, null, null);
                        return false;
                    }
                    out.write(bytes);
                    out.flush();
                } catch (Exception writeErr) {
                    resolver.delete(uri, null, null);
                    return false;
                }
                ContentValues done = new ContentValues();
                done.put(MediaStore.Images.Media.IS_PENDING, 0);
                resolver.update(uri, done, null, null);
                return true;
            } else {
                Bitmap bitmap = BitmapFactory.decodeByteArray(bytes, 0, bytes.length);
                if (bitmap == null) return false;
                try {
                    String inserted = MediaStore.Images.Media.insertImage(
                            resolver,
                            bitmap,
                            safeName,
                            title != null ? title : "象棋X分享海报"
                    );
                    return inserted != null;
                } finally {
                    bitmap.recycle();
                }
            }
        } catch (Exception e) {
            return false;
        }
    }

    private void applySystemBarStyle(final boolean isLight, final String bgHex) {
        int bgColor = isLight ? Color.parseColor("#DDD3BF") : DARK_CANVAS_COLOR;
        if (bgHex != null && bgHex.trim().startsWith("#")) {
            try {
                bgColor = Color.parseColor(bgHex.trim());
            } catch (Exception ignored) {
                // fallback to default theme color
            }
        }
        getWindow().getDecorView().setBackgroundColor(bgColor);
        getWindow().setStatusBarColor(bgColor);
        getWindow().setNavigationBarColor(bgColor);
        WindowInsetsControllerCompat insetsController =
                WindowCompat.getInsetsController(getWindow(), getWindow().getDecorView());
        if (insetsController != null) {
            insetsController.setAppearanceLightStatusBars(isLight);
            insetsController.setAppearanceLightNavigationBars(isLight);
        }
    }

    private void notifyNativeSpeechDone() {
        runOnUiThread(() -> {
            WebView wv = getBridge() != null ? getBridge().getWebView() : null;
            if (wv != null) {
                wv.evaluateJavascript("window.__xiangqiNativeSpeechDone && window.__xiangqiNativeSpeechDone();", null);
            }
        });
    }

    private String nextUtteranceId() {
        return "xq_" + System.currentTimeMillis() + "_" + utteranceSeq.incrementAndGet();
    }

    private void onUtteranceFinished(final String utteranceId) {
        if (utteranceId != null && utteranceId.equals(activeUtteranceId)) {
            activeUtteranceId = null;
            notifyNativeSpeechDone();
        }
    }

    private void dispatchSpeakNow(final String clean, final boolean interrupt) {
        if (textToSpeech == null) return;
        final String uid = nextUtteranceId();
        activeUtteranceId = uid;
        try {
            int mode = interrupt ? TextToSpeech.QUEUE_FLUSH : TextToSpeech.QUEUE_ADD;
            int rc = textToSpeech.speak(clean, mode, null, uid);
            if (rc != TextToSpeech.SUCCESS) {
                onUtteranceFinished(uid);
            }
        } catch (Exception ignored) {
            onUtteranceFinished(uid);
        }
    }

    private void stopChineseSpeech() {
        pendingTtsText = null;
        activeUtteranceId = null;
        if (textToSpeech != null) {
            try {
                textToSpeech.stop();
            } catch (Exception ignored) {
                // ignore TTS stop errors
            }
        }
    }

    private void speakChineseText(final String text, final boolean interrupt) {
        if (text == null || text.trim().isEmpty()) return;
        final String clean = text.trim();
        if (textToSpeech == null) {
            pendingTtsText = clean;
            pendingTtsInterrupt = interrupt;
            textToSpeech = new TextToSpeech(getApplicationContext(), status -> {
                if (status == TextToSpeech.SUCCESS && textToSpeech != null) {
                    try {
                        textToSpeech.setLanguage(Locale.SIMPLIFIED_CHINESE);
                        textToSpeech.setSpeechRate(1.05f);
                        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.LOLLIPOP) {
                            textToSpeech.setAudioAttributes(
                                    new AudioAttributes.Builder()
                                            .setUsage(AudioAttributes.USAGE_GAME)
                                            .setContentType(AudioAttributes.CONTENT_TYPE_SPEECH)
                                            .build()
                            );
                        }
                        textToSpeech.setOnUtteranceProgressListener(new UtteranceProgressListener() {
                            @Override
                            public void onStart(String utteranceId) {}

                            @Override
                            public void onDone(String utteranceId) {
                                onUtteranceFinished(utteranceId);
                            }

                            @Override
                            @SuppressWarnings("deprecation")
                            public void onError(String utteranceId) {
                                onUtteranceFinished(utteranceId);
                            }

                            @Override
                            public void onError(String utteranceId, int errorCode) {
                                onUtteranceFinished(utteranceId);
                            }

                            @Override
                            public void onStop(String utteranceId, boolean interrupted) {
                                onUtteranceFinished(utteranceId);
                            }
                        });
                        ttsReady = true;
                        if (pendingTtsText != null) {
                            String queued = pendingTtsText;
                            boolean qInterrupt = pendingTtsInterrupt;
                            pendingTtsText = null;
                            dispatchSpeakNow(queued, qInterrupt);
                        }
                    } catch (Exception ignored) {
                        ttsReady = false;
                    }
                }
            });
            return;
        }
        if (!ttsReady) {
            pendingTtsText = clean;
            pendingTtsInterrupt = interrupt;
            return;
        }
        dispatchSpeakNow(clean, interrupt);
    }

    private final class XiangqiAndroidBridge {
        @JavascriptInterface
        public void saveImageBase64(final String reqId, final String base64, final String filename, final String title) {
            ioExecutor.execute(() -> {
                boolean ok = savePngToGallery(base64, filename, title);
                resolveJsBool(reqId, ok);
            });
        }

        @JavascriptInterface
        public void setSystemBarStyle(final boolean isLight, final String bgHex) {
            runOnUiThread(() -> applySystemBarStyle(isLight, bgHex));
        }

        @JavascriptInterface
        public void speakText(final String text, final boolean interrupt) {
            runOnUiThread(() -> speakChineseText(text, interrupt));
        }

        @JavascriptInterface
        public void stopSpeak() {
            runOnUiThread(MainActivity.this::stopChineseSpeech);
        }

        @JavascriptInterface
        public void setKeepScreenOn(final boolean enabled) {
            runOnUiThread(() -> {
                try {
                    if (enabled) {
                        getWindow().addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
                    } else {
                        getWindow().clearFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
                    }
                } catch (Exception ignored) {
                    // ignore
                }
            });
        }

        @JavascriptInterface
        public void vibrate(final String style) {
            runOnUiThread(() -> performHaptic(style));
        }

        @JavascriptInterface
        public void readClipboardText(final String reqId) {
            runOnUiThread(() -> {
                String text = "";
                try {
                    ClipboardManager cm = (ClipboardManager) getSystemService(Context.CLIPBOARD_SERVICE);
                    if (cm != null && cm.hasPrimaryClip()) {
                        ClipData clip = cm.getPrimaryClip();
                        if (clip != null && clip.getItemCount() > 0) {
                            CharSequence seq = clip.getItemAt(0).coerceToText(MainActivity.this);
                            if (seq != null) {
                                text = seq.toString();
                            }
                        }
                    }
                } catch (Exception ignored) {
                    text = "";
                }
                resolveJsString(reqId, text);
            });
        }

        @JavascriptInterface
        public void openExternalUrl(final String targetUrl) {
            if (targetUrl == null) return;
            String lower = targetUrl.trim().toLowerCase();
            if (!lower.startsWith("https://") && !lower.startsWith("http://")) {
                return;
            }
            runOnUiThread(() -> {
                try {
                    Intent intent = new Intent(Intent.ACTION_VIEW, Uri.parse(targetUrl.trim()));
                    intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
                    startActivity(intent);
                } catch (Exception ignored) {
                    // ignore if no browser handles the intent
                }
            });
        }

        @JavascriptInterface
        public void shareText(final String reqId, final String title, final String text, final String url) {
            runOnUiThread(() -> {
                try {
                    StringBuilder sb = new StringBuilder();
                    if (text != null && !text.trim().isEmpty()) {
                        sb.append(text.trim());
                    } else if (title != null && !title.trim().isEmpty()) {
                        sb.append(title.trim());
                    }
                    if (url != null && !url.trim().isEmpty()) {
                        if (sb.length() > 0) sb.append("\n");
                        sb.append(url.trim());
                    }
                    if (sb.length() == 0) {
                        resolveJsBool(reqId, false);
                        return;
                    }
                    Intent sendIntent = new Intent(Intent.ACTION_SEND);
                    sendIntent.setType("text/plain");
                    if (title != null && !title.trim().isEmpty()) {
                        sendIntent.putExtra(Intent.EXTRA_SUBJECT, title.trim());
                    }
                    sendIntent.putExtra(Intent.EXTRA_TEXT, sb.toString());
                    Intent chooser = Intent.createChooser(sendIntent, title != null && !title.trim().isEmpty() ? title.trim() : "分享");
                    startActivity(chooser);
                    resolveJsBool(reqId, true);
                } catch (Exception e) {
                    resolveJsBool(reqId, false);
                }
            });
        }
    }
}
