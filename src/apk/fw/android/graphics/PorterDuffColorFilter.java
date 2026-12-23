package android.graphics;

public class PorterDuffColorFilter extends ColorFilter { public PorterDuffColorFilter(int c, PorterDuff.Mode m) { kind = 1; color = c; mode = m.ordinal(); } }
