package android.util;

public abstract class Property<T, V> { private final String n; private final Class<V> t; public Property(Class<V> t, String n) { this.n = n; this.t = t; } public boolean isReadOnly() { return false; } public void set(T o, V v) { throw new UnsupportedOperationException("Property " + n + " is read-only"); } public abstract V get(T o); public String getName() { return n; } public Class<V> getType() { return t; } }
