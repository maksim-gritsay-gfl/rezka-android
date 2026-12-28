package app.rezka.tv;

import android.webkit.CookieManager;
import java.net.CookieHandler;
import java.net.URI;
import java.util.Collections;
import java.util.List;
import java.util.Map;

// Keep HttpURLConnection and WebView in the same cookie store. Capacitor's
// default handler also copies host-only Set-Cookie headers to the app URL.
final class RezkaAccount extends CookieHandler {
    @Override public Map<String,List<String>> get(URI uri, Map<String,List<String>> headers) {
        String cookies = CookieManager.getInstance().getCookie(uri.toString());
        return cookies == null ? Collections.emptyMap()
            : Collections.singletonMap("Cookie", Collections.singletonList(cookies));
    }

    @Override public void put(URI uri, Map<String,List<String>> headers) {
        for (var entry : headers.entrySet()) {
            if (!"Set-Cookie".equalsIgnoreCase(entry.getKey())) continue;
            for (String cookie : entry.getValue()) {
                CookieManager.getInstance().setCookie(uri.toString(), scopeCookie(cookie));
            }
        }
    }

    // A login cookie must not authorize a different subdomain or HTTP.
    static String scopeCookie(String cookie) {
        if (!cookie.startsWith("dle_") && !cookie.startsWith("PHPSESSID=")) return cookie;
        String scoped = cookie.replaceAll("(?i);\\s*Domain\\s*=[^;]*", "");
        return scoped.matches("(?i).*;\\s*Secure\\s*(;.*)?") ? scoped : scoped + "; Secure";
    }

    static boolean signedIn(String root) {
        return hasUserId(CookieManager.getInstance().getCookie(root));
    }

    static boolean hasUserId(String cookies) {
        if (cookies == null) return false;
        for (String pair : cookies.split(";")) {
            if (pair.trim().matches("dle_user_id=[1-9][0-9]*")) return true;
        }
        return false;
    }

    static void logout(String root) {
        CookieManager cookieManager = CookieManager.getInstance();
        String cookies = cookieManager.getCookie(root);
        if (cookies == null) return;
        String host = URI.create(root).getHost();
        for (String pair : cookies.split(";")) {
            String key = pair.trim().split("=", 2)[0];
            if (key.startsWith("dle_") || key.equals("PHPSESSID")) {
                String expired = key + "=; Max-Age=0; Path=/; Secure";
                cookieManager.setCookie(root, expired);
                cookieManager.setCookie(root, expired + "; Domain=" + host);
            }
        }
        cookieManager.flush();
    }
}
