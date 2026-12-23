package android.graphics;

public class LinearGradient extends Shader { public LinearGradient(float a, float b, float c, float d, int[] cs, float[] ps, TileMode t) { kind = 1; g = new float[] { a, b, c, d }; this.cs = cs.clone(); this.ps = even(cs, ps); tx = t.ordinal(); } public LinearGradient(float a, float b, float c, float d, long[] cs, float[] ps, TileMode t) { this(a, b, c, d, ints(cs), ps, t); } public LinearGradient(float a, float b, float c, float d, int x, int y, TileMode t) { this(a, b, c, d, new int[] { x, y }, null, t); } }
