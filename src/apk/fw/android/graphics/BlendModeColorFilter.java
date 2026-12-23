package android.graphics;

public final class BlendModeColorFilter extends ColorFilter { public BlendModeColorFilter(int c, BlendMode m) { kind = 1; color = c; String n = m.name(); mode = n.equals("PLUS") ? 16 : n.equals("MODULATE") ? 14 : PorterDuff.Mode.valueOf(n).ordinal(); } public int getColor() { return color; } }
