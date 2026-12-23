package android.animation;

public class TimeAnimator extends ValueAnimator { public interface TimeListener { void onTimeUpdate(TimeAnimator a, long t, long d); } private TimeListener l; private long prev = -1; public TimeAnimator() { setFloatValues(0, 1); setRepeatCount(-1); } public void setTimeListener(TimeListener x) { l = x; } public void start() { prev = -1; super.start(); } void frame(long now) { if (paused) return; if (st < 0) st = now; long t = now - st, d = prev < 0 ? 0 : t - prev; prev = t; if (l != null) l.onTimeUpdate(this, t, d); } }
