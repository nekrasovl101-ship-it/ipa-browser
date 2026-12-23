package android.graphics;

public final class RecordingCanvas extends Canvas { RecordingCanvas(int w, int h) { super(rec(), w, h); } public boolean isHardwareAccelerated() { return true; } public boolean isOpaque() { return false; } public void drawRenderNode(RenderNode n) { if (n != null) node(x, n); } public void setBitmap(Bitmap b) { throw new UnsupportedOperationException(); } }
