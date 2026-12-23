package android.graphics;

public class ColorMatrixColorFilter extends ColorFilter { public ColorMatrixColorFilter(ColorMatrix m) { this(m.getArray()); } public ColorMatrixColorFilter(float[] a) { kind = 2; mat = a.clone(); } }
