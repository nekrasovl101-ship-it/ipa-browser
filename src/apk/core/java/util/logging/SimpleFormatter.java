package java.util.logging;

import java.util.*; import java.util.function.Supplier;

public class SimpleFormatter extends Formatter { public SimpleFormatter() { } public String format(LogRecord r) { String s = r.getLevel() + ": " + formatMessage(r) + "\n"; if (r.getThrown() != null) { java.io.StringWriter w = new java.io.StringWriter(); r.getThrown().printStackTrace(new java.io.PrintWriter(w)); s += w; } return s; } }
