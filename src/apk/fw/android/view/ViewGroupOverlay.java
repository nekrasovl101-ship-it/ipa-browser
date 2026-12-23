package android.view;
import android.graphics.Canvas;
public class ViewGroupOverlay extends ViewOverlay { private final java.util.ArrayList<View> vs = new java.util.ArrayList<>(); ViewGroupOverlay(View v) { super(v); } public void add(View x) { if (x.getParent() instanceof ViewGroup) ((ViewGroup) x.getParent()).removeView(x); vs.add(x); v.invalidate(); } public void remove(View x) { vs.remove(x); v.invalidate(); } public void clear() { vs.clear(); super.clear(); } void draw0(Canvas c) { super.draw0(c); for (View x : vs) x.draw(c, (ViewGroup) v, 0); } }
