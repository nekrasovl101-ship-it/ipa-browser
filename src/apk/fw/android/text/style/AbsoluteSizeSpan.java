package android.text.style;
import android.text.TextPaint;
public class AbsoluteSizeSpan extends MetricAffectingSpan { private final int s; private final boolean d; public AbsoluteSizeSpan(int s) { this(s, false); } public AbsoluteSizeSpan(int s, boolean d) { this.s = s; this.d = d; } public int getSize() { return s; } public boolean getDip() { return d; } public void updateDrawState(TextPaint p) { p.setTextSize(d ? s * 2 : s); } public void updateMeasureState(TextPaint p) { updateDrawState(p); } }
