package android.text.style;
import android.text.TextPaint;
public class SubscriptSpan extends MetricAffectingSpan { public SubscriptSpan() { } public void updateDrawState(TextPaint p) { p.baselineShift -= (int) (p.ascent() / 2); } public void updateMeasureState(TextPaint p) { updateDrawState(p); } }
