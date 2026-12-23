package android.util;

public abstract class IntProperty<T> extends Property<T, Integer> { public IntProperty(String n) { super(Integer.class, n); } public abstract void setValue(T o, int v); public final void set(T o, Integer v) { setValue(o, v); } }
