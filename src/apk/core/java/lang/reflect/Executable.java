package java.lang.reflect;
import java.lang.annotation.Annotation;
public abstract class Executable extends AccessibleObject implements Member, GenericDeclaration {
  Executable() { } Class<?> clazz; String name; Class<?>[] ptypes; Class<?>[] etypes; int mods;
  public Class<?>[] ptypes() { return ptypes; } public Class<?>[] getParameterTypes() { return ptypes.clone(); } public int getParameterCount() { return ptypes.length; } public native Class<?>[] getExceptionTypes(); public Type[] getGenericExceptionTypes() { return getExceptionTypes(); } public int getModifiers() { return mods & 0xffff; } public abstract Class<?> getDeclaringClass(); public abstract String getName(); public abstract TypeVariable<?>[] getTypeParameters(); public boolean isSynthetic() { return (mods & 0x1000) != 0; } public boolean isVarArgs() { return (mods & 0x80) != 0; }
  public Type[] getGenericParameterTypes() { String s = sig(); return s == null ? getParameterTypes() : new java.lang.Generic(s, this).args(); } native Annotation[][] panns(); public Annotation[][] getParameterAnnotations() { return panns(); } public Parameter[] getParameters() { return new Parameter[0]; } public abstract String toGenericString(); static final java.lang.invoke.MethodType NONE = null; TypeVariable<?>[] tps() { String s = sig(); return s == null ? new TypeVariable<?>[0] : new java.lang.Generic(s, this).params(); }
  static native Object call(Executable m, Object self, Object[] args) throws InvocationTargetException;
}
