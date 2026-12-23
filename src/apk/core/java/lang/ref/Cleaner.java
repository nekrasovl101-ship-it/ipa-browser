package java.lang.ref;

import java.util.concurrent.ThreadFactory;

/** Objects are never followed here: clean() works when it is called by hand. */
public final class Cleaner { private Cleaner() { } public static Cleaner create() { return new Cleaner(); } public static Cleaner create(ThreadFactory f) { return new Cleaner(); } public Cleanable register(Object o, Runnable r) { java.util.Objects.requireNonNull(o); java.util.Objects.requireNonNull(r); return new Cleanable() { private Runnable x = r; public void clean() { Runnable q = x; x = null; if (q != null) q.run(); } }; } public interface Cleanable { void clean(); } }
