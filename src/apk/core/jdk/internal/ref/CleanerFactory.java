package jdk.internal.ref;

import java.lang.ref.Cleaner;

/** Nothing outside the page needs cleaning. */
public final class CleanerFactory { public static Cleaner cleaner() { return C.C; } private static final class C { static final Cleaner C = Cleaner.create(); } }
