package android.view.animation;

public class DecelerateInterpolator extends BaseInterpolator { private final float f; public DecelerateInterpolator() { f = 1; } public DecelerateInterpolator(float f) { this.f = f; } public DecelerateInterpolator(android.content.Context c, android.util.AttributeSet a) { f = c.getResources().all(c.getTheme(), a, 0, 0).getFloat(android.R.attr.factor, 1); } public float getInterpolation(float t) { return f == 1 ? 1 - (1 - t) * (1 - t) : (float) (1 - Math.pow(1 - t, 2 * f)); } }
