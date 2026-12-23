package android.text.style;
import android.text.TextPaint;
public class ScaleXSpan extends MetricAffectingSpan { private final float k; public ScaleXSpan(float k) { this.k = k; } public float getScaleX() { return k; } public void updateDrawState(TextPaint p) { p.setTextScaleX(p.getTextScaleX() * k); } public void updateMeasureState(TextPaint p) { updateDrawState(p); } }
