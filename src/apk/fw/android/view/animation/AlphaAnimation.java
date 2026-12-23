package android.view.animation;

public class AlphaAnimation extends Animation { private final float a, b; public AlphaAnimation(float a, float b) { this.a = a; this.b = b; } public AlphaAnimation(android.content.Context c, android.util.AttributeSet s) { super(c, s); android.content.res.TypedArray z = c.getResources().all(c.getTheme(), s, 0, 0); a = z.getFloat(android.R.attr.fromAlpha, 1); b = z.getFloat(android.R.attr.toAlpha, 1); } protected void applyTransformation(float t, Transformation o) { o.setAlpha(a + (b - a) * t); } }
