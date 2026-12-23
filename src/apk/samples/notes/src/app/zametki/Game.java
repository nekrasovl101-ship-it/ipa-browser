package app.zametki;

import android.app.Activity; import android.content.Context; import android.graphics.*; import android.os.Bundle; import android.view.*; import java.util.*;

/** Balls that bounce and run away from the finger. */
public class Game extends Activity {
  @Override protected void onCreate(Bundle b) { super.onCreate(b); setContentView(new Field(this)); }
  static class Field extends View {
    final float[][] p = new float[24][]; final Paint q = new Paint(Paint.ANTI_ALIAS_FLAG); int pop; long last; Field(Context c) { super(c); setBackgroundColor(0xff101428); }
    @Override protected void onDraw(Canvas c) {
      super.onDraw(c); float d = getResources().getDisplayMetrics().density, w = getWidth(), h = getHeight(); Random r = new Random(); long t = System.nanoTime(); float dt = Math.min(.05f, (t - last) / 1e9f); last = t;
      for (int i = 0; i < p.length; i++) { if (p[i] == null) p[i] = new float[] { r.nextFloat() * w, r.nextFloat() * h, (r.nextFloat() - .5f) * 500 * d, (r.nextFloat() - .5f) * 500 * d, (12 + r.nextInt(18)) * d, Color.HSVToColor(new float[] { r.nextInt(360), .7f, 1 }) }; float[] b = p[i]; b[0] += b[2] * dt; b[1] += b[3] * dt; if (b[0] < b[4] || b[0] > w - b[4]) { b[2] = -b[2]; b[0] = Math.max(b[4], Math.min(w - b[4], b[0])); } if (b[1] < b[4] || b[1] > h - b[4]) { b[3] = -b[3]; b[1] = Math.max(b[4], Math.min(h - b[4], b[1])); } q.setShader(new RadialGradient(b[0] - b[4] / 3, b[1] - b[4] / 3, b[4] * 1.3f, Color.WHITE, (int) b[5], Shader.TileMode.CLAMP)); c.drawCircle(b[0], b[1], b[4], q); }
      q.setShader(null); q.setColor(Color.WHITE); q.setTextSize(20 * d); c.drawText("Лопнуто: " + pop, 16 * d, 32 * d, q); postInvalidateOnAnimation();
    }
    @Override public boolean onTouchEvent(MotionEvent e) { if (e.getAction() == MotionEvent.ACTION_DOWN) for (int i = 0; i < p.length; i++) if (p[i] != null && Math.hypot(p[i][0] - e.getX(), p[i][1] - e.getY()) < p[i][4] * 1.4f) { p[i] = null; pop++; } return true; }
  }
}
