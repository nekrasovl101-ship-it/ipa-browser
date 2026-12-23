package android.animation;
import android.graphics.PointF;
public class PointFEvaluator implements TypeEvaluator<PointF> { public PointFEvaluator() { } public PointFEvaluator(PointF r) { } public PointF evaluate(float f, PointF a, PointF b) { return new PointF(a.x + f * (b.x - a.x), a.y + f * (b.y - a.y)); } }
