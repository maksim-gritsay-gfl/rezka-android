package app.rezka.tv;

import org.json.JSONObject;
import java.net.HttpURLConnection;
import java.net.URL;
import java.util.Locale;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;

// The Capacitor WebView can be suspended while Media3 plays. Run writes here,
// in order, without holding the player Activity or opening verification UI.
final class RezkaProgress {
    private static final ExecutorService uploads = Executors.newSingleThreadExecutor();
    private final JSONObject target;
    private final android.os.ResultReceiver history;
    private long lastAt, lastPosition = -1;

    RezkaProgress(JSONObject target, long now, android.os.ResultReceiver history) {
        this.history = history;
        this.target = target;
        lastAt = now;
    }

    static String times(long positionMs, long durationMs) {
        return String.format(Locale.ROOT, "current_time=%.4f&duration=%.4f",
            Math.min(1.0, (double)positionMs / durationMs), durationMs / 1000.0);
    }

    boolean due(long position, long duration, long now, boolean force) {
        if (duration <= 0 || position <= 0 || position == lastPosition || (lastPosition >= 0 && !force && now - lastAt < 30000)) return false;
        lastPosition = position;
        lastAt = now;
        return true;
    }

    void save(long position, long duration, boolean force) {
        if (target == null || !due(position, duration, android.os.SystemClock.elapsedRealtime(), force)) return;
        uploads.execute(() -> {
            try {
                URL page = new URL(target.getString("referer"));
                if (!"https".equals(page.getProtocol()) || page.getUserInfo()!=null || page.getPort()!=-1) return;
                String root = new URL(page, "/").toString();
                if (!RezkaAccount.signedIn(root)) return;
                String id = target.getString("id"), translator = target.getString("translator");
                String season = target.getString("season"), episode = target.getString("episode");
                String common = "id=" + id + "&translator_id=" + translator;
                if (!post(page, "/ajax/send_watching/", "action=add&" + common)) return;
                if (!RezkaAccount.signedIn(root)) return;
                post(page, "/ajax/send_save/", "post_" + common + "&season=" + season +
                    "&episode=" + episode + "&" + times(position, duration));
            } catch (Exception ignored) {
                // Local progress is already saved. Retry on the next checkpoint.
            }
        });
    }

    void finish() {
        // Queue the notification behind the final POST without delaying close().
        if (target != null && history != null) uploads.execute(() -> history.send(2, null));
    }

    private static boolean post(URL page, String path, String form) throws Exception {
        HttpURLConnection connection = (HttpURLConnection)new URL(page, path).openConnection();
        try {
            connection.setInstanceFollowRedirects(false);
            connection.setConnectTimeout(5000);
            connection.setReadTimeout(5000);
            connection.setRequestProperty("User-Agent", RezkaTVPlugin.USER_AGENT);
            connection.setRequestProperty("Referer", page.toString());
            RezkaTVPlugin.postForm(connection, form);
            int status = connection.getResponseCode();
            if (status < 200 || status >= 300) return false;
            String text = RezkaTVPlugin.readBody(connection, status);
            return !RezkaTVPlugin.challenge(text) && !text.trim().startsWith("<");
        } finally {
            connection.disconnect();
        }
    }
}
