package android.os;

public class RemoteException extends android.util.AndroidException { public RemoteException() { } public RemoteException(String s) { super(s); } public RuntimeException rethrowFromSystemServer() { throw new RuntimeException(this); } }
