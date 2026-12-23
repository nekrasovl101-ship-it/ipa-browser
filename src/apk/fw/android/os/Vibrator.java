package android.os;

public abstract class Vibrator { public Vibrator() { } public abstract boolean hasVibrator(); public abstract boolean hasAmplitudeControl(); public abstract void cancel(); public abstract void vibrate(long m); public abstract void vibrate(long[] p, int r); public abstract void vibrate(VibrationEffect e); public void vibrate(long m, android.media.AudioAttributes a) { vibrate(m); } public void vibrate(VibrationEffect e, android.media.AudioAttributes a) { vibrate(e); } public int getId() { return 0; } }
