package java.lang.reflect;
public class Proxy implements java.io.Serializable {
  protected InvocationHandler h; protected Proxy(InvocationHandler h) { this.h = h; } private static native Class<?> make(Class<?>[] i); private static native void bind(Object p, InvocationHandler h); private static native Object alloc(Class<?> c);
  public static Object newProxyInstance(ClassLoader l, Class<?>[] i, InvocationHandler h) { if (h == null) throw new NullPointerException(); Object o = alloc(make(i)); ((Proxy) o).h = h; return o; } public static boolean isProxyClass(Class<?> c) { return Proxy.class.isAssignableFrom(c) && c != Proxy.class; } public static InvocationHandler getInvocationHandler(Object p) { return ((Proxy) p).h; } public static Class<?> getProxyClass(ClassLoader l, Class<?>... i) { return make(i); }
  /** Called by the virtual machine for each interface method of a proxy. */ static Object up(Proxy p, Method m, Object[] a) throws Throwable { return p.h.invoke(p, m, a); }
}
