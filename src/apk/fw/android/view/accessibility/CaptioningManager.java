package android.view.accessibility;
import java.util.Locale;
public class CaptioningManager { CaptioningManager() { } public boolean isEnabled() { return false; } public Locale getLocale() { return null; } public float getFontScale() { return 1; } public CaptionStyle getUserStyle() { return null; } public void addCaptioningChangeListener(CaptioningChangeListener l) { } public void removeCaptioningChangeListener(CaptioningChangeListener l) { } public static class CaptioningChangeListener { } public static final class CaptionStyle { } }
