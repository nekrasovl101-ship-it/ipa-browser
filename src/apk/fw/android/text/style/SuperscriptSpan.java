package android.text.style;
import android.text.TextPaint;
public class SuperscriptSpan extends MetricAffectingSpan { public SuperscriptSpan() { } public void updateDrawState(TextPaint p) { p.baselineShift += (int) (p.ascent() / 2); } public void updateMeasureState(TextPaint p) { updateDrawState(p); } }
