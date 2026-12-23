package android.view.animation;

public class AnticipateOvershootInterpolator extends BaseInterpolator { private final float k; public AnticipateOvershootInterpolator() { k = 3; } public AnticipateOvershootInterpolator(float t) { k = t * 1.5f; } public AnticipateOvershootInterpolator(float t, float e) { k = t * e; } public AnticipateOvershootInterpolator(android.content.Context c, android.util.AttributeSet a) { this(); } public float getInterpolation(float t) { if (t < .5f) { t *= 2; return .5f * t * t * ((k + 1) * t - k); } t = t * 2 - 2; return .5f * (t * t * ((k + 1) * t + k) + 2); } }
