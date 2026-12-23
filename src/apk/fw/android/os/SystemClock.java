package android.os;

public final class SystemClock { public static native long uptimeMillis(); public static long elapsedRealtime() { return uptimeMillis(); } public static long elapsedRealtimeNanos() { return uptimeMillis() * 1000000; } public static long currentThreadTimeMillis() { return uptimeMillis(); } public static void sleep(long ms) { try { Thread.sleep(ms); } catch (InterruptedException e) { } } }
