package android.animation;
import android.graphics.Rect;
public class RectEvaluator implements TypeEvaluator<Rect> { public RectEvaluator() { } public RectEvaluator(Rect r) { } public Rect evaluate(float f, Rect a, Rect b) { return new Rect(a.left + (int) ((b.left - a.left) * f), a.top + (int) ((b.top - a.top) * f), a.right + (int) ((b.right - a.right) * f), a.bottom + (int) ((b.bottom - a.bottom) * f)); } }
