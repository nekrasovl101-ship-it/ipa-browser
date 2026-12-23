package android.graphics;

public class Picture { private int w, h; private Bitmap b; public Picture() { } public Picture(Picture p) { w = p.w; h = p.h; b = p.b; } public Canvas beginRecording(int w, int h) { this.w = w; this.h = h; b = Bitmap.createBitmap(Math.max(1, w), Math.max(1, h), Bitmap.Config.ARGB_8888); return new Canvas(b); } public void endRecording() { } public int getWidth() { return w; } public int getHeight() { return h; } public void draw(Canvas c) { if (b != null) c.drawBitmap(b, 0, 0, null); } }
