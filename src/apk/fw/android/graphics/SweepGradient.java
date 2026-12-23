package android.graphics;

public class SweepGradient extends Shader { public SweepGradient(float x, float y, int[] cs, float[] ps) { kind = 3; g = new float[] { x, y }; this.cs = cs.clone(); this.ps = even(cs, ps); } public SweepGradient(float x, float y, long[] cs, float[] ps) { this(x, y, ints(cs), ps); } public SweepGradient(float x, float y, int a, int b) { this(x, y, new int[] { a, b }, null); } }
