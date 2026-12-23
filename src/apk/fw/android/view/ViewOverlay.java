package android.view;
import android.graphics.*; import android.graphics.drawable.Drawable;
public class ViewOverlay { final View v; final java.util.ArrayList<Drawable> l = new java.util.ArrayList<>(); ViewOverlay(View v) { this.v = v; } public void add(Drawable d) { l.add(d); v.invalidate(); } public void remove(Drawable d) { l.remove(d); v.invalidate(); } public void clear() { l.clear(); v.invalidate(); } void draw0(Canvas c) { for (Drawable d : l) d.draw(c); } }
