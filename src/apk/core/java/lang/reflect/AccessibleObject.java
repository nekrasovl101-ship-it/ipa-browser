package java.lang.reflect;
import java.lang.annotation.Annotation;
public class AccessibleObject implements AnnotatedElement {
  boolean override; protected AccessibleObject() { } public void setAccessible(boolean f) { override = f; } public static void setAccessible(AccessibleObject[] a, boolean f) { for (AccessibleObject o : a) o.setAccessible(f); } public boolean isAccessible() { return override; } public final boolean trySetAccessible() { override = true; return true; } public final boolean canAccess(Object o) { return true; } static void checkPermission() { }
  native Annotation[] anns(); native String sig(); private Annotation[] an; Annotation[] ann() { if (an == null) an = anns(); return an; } @SuppressWarnings("unchecked") public <A extends Annotation> A getAnnotation(Class<A> c) { for (Annotation a : ann()) if (c.isInstance(a)) return (A) a; return null; } public Annotation[] getAnnotations() { return ann().clone(); } public Annotation[] getDeclaredAnnotations() { return ann().clone(); } public boolean isAnnotationPresent(Class<? extends Annotation> c) { return getAnnotation(c) != null; }
}
