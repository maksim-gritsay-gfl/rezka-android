package app.rezka.tv;

import static org.junit.Assert.*;
import org.junit.Test;

public class RezkaProgressTest {
    @Test public void usesFractionAndSeconds() {
        assertEquals("current_time=0.2500&duration=120.5000", RezkaProgress.times(30125,120500));
        assertEquals("current_time=1.0000&duration=60.0000", RezkaProgress.times(61000,60000));
    }

    @Test public void periodicSavesAndForcedExitsDoNotDuplicate() {
        RezkaProgress progress = new RezkaProgress(null,0,null);
        assertFalse(progress.due(0,90000,1,true));
        assertFalse(progress.due(2000,0,2,true));
        assertTrue(progress.due(5000,90000,5000,false));
        assertFalse(progress.due(30000,90000,30000,false));
        assertTrue(progress.due(35000,90000,35000,false));
        assertTrue(progress.due(36000,90000,36000,true));
        assertFalse(progress.due(36000,90000,36001,true));
        assertTrue(progress.due(15000,90000,37000,true));
    }
}
