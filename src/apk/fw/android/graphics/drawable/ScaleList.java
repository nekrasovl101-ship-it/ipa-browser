package android.graphics.drawable;

/** The progress spinner of the system: a still picture and an animated one, of which the animated one is shown. */
public class ScaleList extends StateListDrawable implements Animatable { public ScaleList() { } protected boolean onStateChange(int[] s) { boolean c = cur != null && cur.isStateful() && cur.setState(s); for (int i = getChildCount() - 1; i >= 0; i--) if (getStateDrawable(i) instanceof Animatable) return selectDrawable(i) | c; return selectDrawable(0) | c; } public void start() { if (cur instanceof Animatable) ((Animatable) cur).start(); } public void stop() { if (cur instanceof Animatable) ((Animatable) cur).stop(); } public boolean isRunning() { return cur instanceof Animatable && ((Animatable) cur).isRunning(); } }
