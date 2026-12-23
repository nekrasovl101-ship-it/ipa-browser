package android.view;
import android.graphics.Rect;
public final class WindowMetrics { private final Rect b; private final WindowInsets i; public WindowMetrics(Rect b, WindowInsets i) { this.b = b; this.i = i; } public WindowMetrics(Rect b, WindowInsets i, float d) { this(b, i); } public Rect getBounds() { return new Rect(b); } public WindowInsets getWindowInsets() { return i; } public float getDensity() { return 2; } }
