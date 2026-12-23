package android.graphics.drawable.shapes;
import android.graphics.*;
public class PathShape extends Shape { private final Path p; private final float sw, sh; private float x = 1, y = 1; public PathShape(Path p, float w, float h) { this.p = p; sw = w; sh = h; } public void draw(Canvas c, Paint q) { c.save(); c.scale(x, y); c.drawPath(p, q); c.restore(); } protected void onResize(float w, float h) { x = w / sw; y = h / sh; } public PathShape clone() throws CloneNotSupportedException { return (PathShape) super.clone(); } }
