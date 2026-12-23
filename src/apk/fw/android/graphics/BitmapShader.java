package android.graphics;

public class BitmapShader extends Shader { public BitmapShader(Bitmap b, TileMode x, TileMode y) { kind = 4; bmp = b; tx = x.ordinal(); ty = y.ordinal(); } }
