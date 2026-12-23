package android.graphics.drawable.shapes;
import android.graphics.*;
public class RectShape extends Shape { private RectF r = new RectF(); public RectShape() { } public void draw(Canvas c, Paint p) { c.drawRect(r, p); } public void getOutline(Outline o) { o.setRect(0, 0, (int) Math.ceil(r.right), (int) Math.ceil(r.bottom)); } protected void onResize(float a, float b) { r = new RectF(0, 0, a, b); } protected final RectF rect() { return r; } public RectShape clone() throws CloneNotSupportedException { return (RectShape) super.clone(); } }
