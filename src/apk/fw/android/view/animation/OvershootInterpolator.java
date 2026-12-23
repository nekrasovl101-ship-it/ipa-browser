package android.view.animation;

public class OvershootInterpolator extends BaseInterpolator { private final float k; public OvershootInterpolator() { k = 2; } public OvershootInterpolator(float t) { k = t; } public OvershootInterpolator(android.content.Context c, android.util.AttributeSet a) { k = c.getResources().all(c.getTheme(), a, 0, 0).getFloat(android.R.attr.tension, 2); } public float getInterpolation(float t) { t -= 1; return t * t * ((k + 1) * t + k) + 1; } }
