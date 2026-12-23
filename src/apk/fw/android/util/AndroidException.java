package android.util;

public class AndroidException extends Exception { public AndroidException() { } public AndroidException(String s) { super(s); } public AndroidException(String s, Throwable c) { super(s, c); } public AndroidException(Exception e) { super(e); } }
