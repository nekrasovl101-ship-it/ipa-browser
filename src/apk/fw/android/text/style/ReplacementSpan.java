package android.text.style;
import android.text.TextPaint; import android.graphics.*;
public abstract class ReplacementSpan extends MetricAffectingSpan { public ReplacementSpan() { } public abstract int getSize(Paint p, CharSequence t, int a, int b, Paint.FontMetricsInt f); public abstract void draw(Canvas c, CharSequence t, int a, int b, float x, int top, int y, int bot, Paint p); public CharSequence getContentDescription() { return null; } public void setContentDescription(CharSequence c) { } public void updateMeasureState(TextPaint p) { } public void updateDrawState(TextPaint p) { } }
