package android.animation;

public class FloatEvaluator implements TypeEvaluator<Number> { public FloatEvaluator() { } public Float evaluate(float f, Number a, Number b) { float x = a.floatValue(); return x + f * (b.floatValue() - x); } }
