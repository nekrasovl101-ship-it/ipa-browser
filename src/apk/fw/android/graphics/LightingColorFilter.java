package android.graphics;

public class LightingColorFilter extends ColorFilter { public LightingColorFilter(int m, int a) { kind = 2; mat = new float[] { Color.red(m) / 255f, 0, 0, 0, Color.red(a), 0, Color.green(m) / 255f, 0, 0, Color.green(a), 0, 0, Color.blue(m) / 255f, 0, Color.blue(a), 0, 0, 0, 1, 0 }; } }
