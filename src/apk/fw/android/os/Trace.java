package android.os;

public final class Trace { private Trace() { } public static boolean isEnabled() { return false; } public static void beginSection(String s) { } public static void endSection() { } public static void beginAsyncSection(String s, int i) { } public static void endAsyncSection(String s, int i) { } public static void setCounter(String s, long v) { } }
