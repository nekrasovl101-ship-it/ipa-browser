package android.view.animation;

public class CycleInterpolator extends BaseInterpolator { private final float n; public CycleInterpolator(float n) { this.n = n; } public CycleInterpolator(android.content.Context c, android.util.AttributeSet a) { n = c.getResources().all(c.getTheme(), a, 0, 0).getFloat(android.R.attr.cycles, 1); } public float getInterpolation(float t) { return (float) Math.sin(2 * n * Math.PI * t); } }
