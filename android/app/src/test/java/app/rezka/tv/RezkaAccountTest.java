package app.rezka.tv;

import static org.junit.Assert.*;
import org.junit.Test;

public class RezkaAccountTest {
    @Test public void detectsOnlyPositiveUserIds() {
        assertTrue(RezkaAccount.hasUserId("theme=dark; dle_user_id=42; foo=1"));
        assertFalse(RezkaAccount.hasUserId(null));
        assertFalse(RezkaAccount.hasUserId("dle_user_id=0"));
        assertFalse(RezkaAccount.hasUserId("dle_user_id=deleted"));
        assertFalse(RezkaAccount.hasUserId("other_dle_user_id=42"));
    }

    @Test public void keepsSessionHostOnlyAndPreservesExpiry() {
        assertEquals("dle_password=demo; Path=/; HttpOnly; Max-Age=600; Secure",
            RezkaAccount.scopeCookie("dle_password=demo; DOMAIN=.example.org; Path=/; HttpOnly; Max-Age=600"));
        assertEquals("dle_user_id=; Max-Age=0; Secure",
            RezkaAccount.scopeCookie("dle_user_id=; Max-Age=0; Secure; Domain=example.org"));
        assertEquals("theme=dark; Domain=example.org", RezkaAccount.scopeCookie("theme=dark; Domain=example.org"));
    }
}
