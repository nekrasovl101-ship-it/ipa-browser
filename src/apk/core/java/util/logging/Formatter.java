package java.util.logging;

import java.util.*; import java.util.function.Supplier;

public abstract class Formatter { protected Formatter() { } public abstract String format(LogRecord r); public String getHead(Handler h) { return ""; } public String getTail(Handler h) { return ""; } public String formatMessage(LogRecord r) { String s = r.getMessage(); Object[] p = r.getParameters(); if (s == null || p == null || p.length == 0 || s.indexOf("{0") < 0 && s.indexOf("{1") < 0) return s; try { return java.text.MessageFormat.format(s, p); } catch (Exception e) { return s; } } }
