package android.graphics.drawable.shapes;
import android.graphics.*;
public class ArcShape extends RectShape { private final float a, s; public ArcShape(float a, float s) { this.a = a; this.s = s; } public final float getStartAngle() { return a; } public final float getSweepAngle() { return s; } public void draw(Canvas c, Paint p) { c.drawArc(rect(), a, s, true, p); } public void getOutline(Outline o) { } public ArcShape clone() throws CloneNotSupportedException { return (ArcShape) super.clone(); } }
