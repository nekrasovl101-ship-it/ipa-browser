package android.view.animation;

public class BounceInterpolator extends BaseInterpolator { public BounceInterpolator() { } public BounceInterpolator(android.content.Context c, android.util.AttributeSet a) { } private static float b(float t) { return t * t * 8; } public float getInterpolation(float t) { t *= 1.1226f; return t < .3535f ? b(t) : t < .7408f ? b(t - .54719f) + .7f : t < .9644f ? b(t - .8526f) + .9f : b(t - 1.0435f) + .95f; } }
