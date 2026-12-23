package android.database;

public class CursorIndexOutOfBoundsException extends IndexOutOfBoundsException { public CursorIndexOutOfBoundsException(int i, int n) { super("Index " + i + " requested, with a size of " + n); } public CursorIndexOutOfBoundsException(String s) { super(s); } }
