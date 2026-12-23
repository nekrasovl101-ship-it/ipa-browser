package android.os;

public class OperationCanceledException extends RuntimeException { public OperationCanceledException() { } public OperationCanceledException(String s) { super(s == null ? "The operation has been canceled." : s); } }
