package app.rezka.tv;

import com.getcapacitor.BridgeActivity;
import android.os.Bundle;
import android.view.KeyEvent;
import android.view.View;
import android.view.inputmethod.InputMethodManager;
import android.content.Intent;
import androidx.activity.OnBackPressedCallback;

public class MainActivity extends BridgeActivity {
    @Override public void onCreate(Bundle state) {
        registerPlugin(RezkaTVPlugin.class);
        registerPlugin(RezkaSyncPlugin.class);
        super.onCreate(state);
        DeviceProfile.configureOrientation(this);
        bridge.getWebView().getSettings().setUserAgentString(bridge.getWebView().getSettings().getUserAgentString()+ (DeviceProfile.isTV(this)?" RezkaDeviceTV":" RezkaDeviceTouch"));
        // CSS already scales with the TV viewport. Applying the system font
        // multiplier again inflates fixed TV layouts and clips their controls.
        bridge.getWebView().getSettings().setTextZoom(100);
        if((getApplicationInfo().flags & android.content.pm.ApplicationInfo.FLAG_DEBUGGABLE)!=0 && getIntent().getBooleanExtra("preview",false))bridge.getWebView().loadUrl("https://localhost/?preview=1");
        getOnBackPressedDispatcher().addCallback(this, new OnBackPressedCallback(true) {
            @Override public void handleOnBackPressed() {
                if(imeVisible()){InputMethodManager imm=(InputMethodManager)getSystemService(INPUT_METHOD_SERVICE);if(imm!=null)imm.hideSoftInputFromWindow(bridge.getWebView().getWindowToken(),0);return;}
                sendKey("Escape");
            }
        });
        immersive();
    }
    private void immersive() { if(!DeviceProfile.isTV(this)){getWindow().clearFlags(android.view.WindowManager.LayoutParams.FLAG_FULLSCREEN);getWindow().getDecorView().setBackgroundColor(0xFF111216);findViewById(android.R.id.content).setBackgroundColor(0xFF111216);androidx.core.view.WindowInsetsControllerCompat bars=new androidx.core.view.WindowInsetsControllerCompat(getWindow(),getWindow().getDecorView());bars.setAppearanceLightStatusBars(false);bars.setAppearanceLightNavigationBars(false);getWindow().getDecorView().setSystemUiVisibility(View.SYSTEM_UI_FLAG_LAYOUT_STABLE);androidx.core.view.ViewCompat.setOnApplyWindowInsetsListener(findViewById(android.R.id.content),(view,insets)->{androidx.core.graphics.Insets edges=insets.getInsets(androidx.core.view.WindowInsetsCompat.Type.systemBars()|androidx.core.view.WindowInsetsCompat.Type.displayCutout());view.setPadding(edges.left,edges.top,edges.right,edges.bottom);return insets;});androidx.core.view.ViewCompat.requestApplyInsets(findViewById(android.R.id.content));return;}getWindow().getDecorView().setSystemUiVisibility(View.SYSTEM_UI_FLAG_FULLSCREEN | View.SYSTEM_UI_FLAG_HIDE_NAVIGATION | View.SYSTEM_UI_FLAG_IMMERSIVE_STICKY | View.SYSTEM_UI_FLAG_LAYOUT_FULLSCREEN | View.SYSTEM_UI_FLAG_LAYOUT_HIDE_NAVIGATION | View.SYSTEM_UI_FLAG_LAYOUT_STABLE); }
    @Override public void onConfigurationChanged(android.content.res.Configuration configuration) { super.onConfigurationChanged(configuration); immersive(); }
    @Override public void onWindowFocusChanged(boolean focus) { super.onWindowFocusChanged(focus); if(focus) immersive(); }
    @Override public void onDetachedFromWindow() {
        // A fullscreen native player can detach the TV window temporarily. Capacitor's
        // default hook destroys its WebView, so only run that cleanup when finishing.
        if(isFinishing())super.onDetachedFromWindow();
    }
    private boolean imeVisible() {
        View root = getWindow().getDecorView();
        if (android.os.Build.VERSION.SDK_INT >= 30 && root.getRootWindowInsets() != null) {
            return root.getRootWindowInsets().isVisible(android.view.WindowInsets.Type.ime());
        }
        android.graphics.Rect visible = new android.graphics.Rect();
        root.getWindowVisibleDisplayFrame(visible);
        int height = root.getHeight();
        return height > 0 && (height - visible.bottom) > height * 0.15;
    }
    private void tapFocusedEditable(double normX, double normY) {
        View webView = bridge.getWebView();
        if (webView == null) return;
        webView.requestFocus();
        float x = (float) (Math.max(0.0, Math.min(1.0, normX)) * webView.getWidth());
        float y = (float) (Math.max(0.0, Math.min(1.0, normY)) * webView.getHeight());
        long now = android.os.SystemClock.uptimeMillis();
        android.view.MotionEvent down = android.view.MotionEvent.obtain(now, now, android.view.MotionEvent.ACTION_DOWN, x, y, 0);
        down.setSource(android.view.InputDevice.SOURCE_TOUCHSCREEN);
        android.view.MotionEvent up = android.view.MotionEvent.obtain(now, now + 20, android.view.MotionEvent.ACTION_UP, x, y, 0);
        up.setSource(android.view.InputDevice.SOURCE_TOUCHSCREEN);
        webView.dispatchTouchEvent(down);
        webView.dispatchTouchEvent(up);
        down.recycle();
        up.recycle();
    }
    private void sendKey(String key) { bridge.getWebView().evaluateJavascript("(document.activeElement || window).dispatchEvent(new KeyboardEvent('keydown',{key:'"+key+"',bubbles:true,cancelable:true}))",null); }
    @Override protected void onNewIntent(Intent intent) {
        super.onNewIntent(intent);
        if(bridge==null||(getApplicationInfo().flags & android.content.pm.ApplicationInfo.FLAG_DEBUGGABLE)==0)return;
        if(intent.getBooleanExtra("freshVerification",false)){getSharedPreferences("verification",MODE_PRIVATE).edit().putBoolean("concealed",true).apply();android.webkit.CookieManager.getInstance().removeAllCookies(ignored->{android.webkit.CookieManager.getInstance().flush();bridge.getWebView().evaluateJavascript("(()=>{const s=JSON.parse(localStorage.getItem('rezka.tv.v1')||'{}');s.settings={...s.settings,mode:'live',mirror:'https://omnirezka.tv/'};localStorage.setItem('rezka.tv.v1',JSON.stringify(s));location.href='https://localhost';})()",null);});}
        if(intent.getBooleanExtra("snapshot",false))bridge.getWebView().evaluateJavascript("(()=>{const s=JSON.parse(localStorage.getItem('rezka.tv.v1')||'{}');return JSON.stringify({url:location.href,body:document.body.innerText.slice(0,1200),focus:document.activeElement?.dataset?.focusId,settings:s.settings,history:s.history?.map(r=>({id:r.item.id,season:r.season,episode:r.episode,translator:r.translator,position:r.position,duration:r.duration,completed:r.completed})),favorites:s.favorites?.map(i=>i.id)});})()",value->android.util.Log.d("RezkaTest",value));
        if(intent.getBooleanExtra("live",false))bridge.getWebView().evaluateJavascript("(()=>{const s=JSON.parse(localStorage.getItem('rezka.tv.v1')||'{}');s.settings={...s.settings,mode:'live'};localStorage.setItem('rezka.tv.v1',JSON.stringify(s));location.href='https://localhost';})()",null);
        String mirror=intent.getStringExtra("mirror");if(mirror!=null)bridge.getWebView().evaluateJavascript("(()=>{const s=JSON.parse(localStorage.getItem('rezka.tv.v1')||'{}');s.settings={...s.settings,mode:'live',mirror:"+org.json.JSONObject.quote(mirror)+"};localStorage.setItem('rezka.tv.v1',JSON.stringify(s));location.href='https://localhost';})()",null);
        if(intent.getBooleanExtra("audit",false))bridge.getWebView().evaluateJavascript("window.dispatchEvent(new Event('rezka-test-live'))",null);
    }
    @Override public boolean dispatchKeyEvent(KeyEvent event) {
        String key = switch(event.getKeyCode()) {
            case KeyEvent.KEYCODE_DPAD_LEFT -> "ArrowLeft";
            case KeyEvent.KEYCODE_DPAD_RIGHT -> "ArrowRight";
            case KeyEvent.KEYCODE_DPAD_UP -> "ArrowUp";
            case KeyEvent.KEYCODE_DPAD_DOWN -> "ArrowDown";
            default -> null;
        };
        // Let the platform IME handle text editing while it owns focus.
        if (DeviceProfile.isTV(this) && key!=null && !imeVisible()) {
            // Let WebView turn the platform key into a DOM key event directly.
            // evaluateJavascript adds a renderer-process round trip for every
            // remote repeat and makes horizontal shelves feel delayed.
            if(event.getAction()==KeyEvent.ACTION_DOWN) bridge.getWebView().dispatchKeyEvent(event);
            return true;
        }
        if(DeviceProfile.isTV(this)&&event.getKeyCode()==KeyEvent.KEYCODE_DPAD_CENTER && !imeVisible()) {
            if(event.getAction()==KeyEvent.ACTION_DOWN && event.getRepeatCount()==0) {
                bridge.getWebView().evaluateJavascript("(()=>{const editable='input:not([type=button]):not([type=submit]):not([type=reset]):not([type=checkbox]):not([type=radio]):not([type=file]):not([readonly]):not([disabled]),textarea:not([readonly]):not([disabled])';const active=document.activeElement;const input=active?.matches?.(editable)?active:(active?.tagName==='LABEL'?active.control:active?.querySelector?.(editable));if(input?.matches?.(editable)){input.focus();const r=input.getBoundingClientRect();return JSON.stringify({x:(r.left+r.width/2)/Math.max(1,window.innerWidth),y:(r.top+r.height/2)/Math.max(1,window.innerHeight)});}active?.click();return null;})()",value->{if(value==null||"null".equals(value))return;try{org.json.JSONObject p=new org.json.JSONObject(new org.json.JSONTokener(value).nextValue().toString());tapFocusedEditable(p.getDouble("x"),p.getDouble("y"));}catch(Exception ignored){}});
            }
            return true;
        }
        return super.dispatchKeyEvent(event);
    }
}
