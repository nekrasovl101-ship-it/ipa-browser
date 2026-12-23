package android.text.style;
import android.graphics.*; import android.text.TextPaint;
public class StyleSpan extends MetricAffectingSpan { private final int s; public StyleSpan(int s) { this.s = s; } public StyleSpan(int s, int f) { this.s = s; } public int getStyle() { return s; } private void a(TextPaint p) { Typeface t = p.getTypeface(); p.setTypeface(Typeface.create(t, (t == null ? 0 : t.getStyle()) | s)); } public void updateDrawState(TextPaint p) { a(p); } public void updateMeasureState(TextPaint p) { a(p); } }
