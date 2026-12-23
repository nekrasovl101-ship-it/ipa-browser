package android.text.style;
import android.text.TextPaint;
public abstract class MetricAffectingSpan extends CharacterStyle implements UpdateLayout { public MetricAffectingSpan() { } public abstract void updateMeasureState(TextPaint p); public MetricAffectingSpan getUnderlying() { return this; } }
