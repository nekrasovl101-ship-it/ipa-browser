package android.text;
import android.graphics.*;
public class TextPaint extends Paint { public int bgColor, baselineShift, linkColor, underlineColor; public int[] drawableState; public float density = 1, underlineThickness; public TextPaint() { } public TextPaint(int f) { super(f); } public TextPaint(Paint p) { super(p); if (p instanceof TextPaint) set((TextPaint) p); } public void set(TextPaint t) { super.set(t); bgColor = t.bgColor; baselineShift = t.baselineShift; linkColor = t.linkColor; drawableState = t.drawableState; density = t.density; } }
