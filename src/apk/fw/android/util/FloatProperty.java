package android.util;

public abstract class FloatProperty<T> extends Property<T, Float> { public FloatProperty(String n) { super(Float.class, n); } public abstract void setValue(T o, float v); public final void set(T o, Float v) { setValue(o, v); } }
