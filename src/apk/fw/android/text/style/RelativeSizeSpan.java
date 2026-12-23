package android.text.style;
import android.text.TextPaint;
public class RelativeSizeSpan extends MetricAffectingSpan { private final float k; public RelativeSizeSpan(float k) { this.k = k; } public float getSizeChange() { return k; } public void updateDrawState(TextPaint p) { p.setTextSize(p.getTextSize() * k); } public void updateMeasureState(TextPaint p) { p.setTextSize(p.getTextSize() * k); } }
