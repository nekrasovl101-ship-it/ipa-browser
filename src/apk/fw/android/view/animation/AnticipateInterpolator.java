package android.view.animation;

public class AnticipateInterpolator extends BaseInterpolator { private final float k; public AnticipateInterpolator() { k = 2; } public AnticipateInterpolator(float t) { k = t; } public AnticipateInterpolator(android.content.Context c, android.util.AttributeSet a) { k = c.getResources().all(c.getTheme(), a, 0, 0).getFloat(android.R.attr.tension, 2); } public float getInterpolation(float t) { return t * t * ((k + 1) * t - k); } }
