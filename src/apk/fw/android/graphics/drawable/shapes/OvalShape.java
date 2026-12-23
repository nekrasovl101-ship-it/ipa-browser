package android.graphics.drawable.shapes;
import android.graphics.*;
public class OvalShape extends RectShape { public OvalShape() { } public void draw(Canvas c, Paint p) { c.drawOval(rect(), p); } public void getOutline(Outline o) { o.setOval(0, 0, (int) Math.ceil(rect().right), (int) Math.ceil(rect().bottom)); } public OvalShape clone() throws CloneNotSupportedException { return (OvalShape) super.clone(); } }
