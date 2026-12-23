package java.util.logging;

import java.util.*; import java.util.function.Supplier;

public class ErrorManager { public static final int GENERIC_FAILURE = 0, WRITE_FAILURE = 1, FLUSH_FAILURE = 2, CLOSE_FAILURE = 3, OPEN_FAILURE = 4, FORMAT_FAILURE = 5; public ErrorManager() { } public void error(String m, Exception e, int c) { System.err.println(m); } }
