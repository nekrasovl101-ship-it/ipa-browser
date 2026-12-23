package java.util.logging;

import java.util.*; import java.util.function.Supplier;

public class LogManager { private static final LogManager M = new LogManager(); final Hashtable<String, Logger> all = new Hashtable<>(); protected LogManager() { } public static LogManager getLogManager() { return M; } public boolean addLogger(Logger l) { return all.putIfAbsent(l.getName(), l) == null; } public Logger getLogger(String n) { return all.get(n); } public Enumeration<String> getLoggerNames() { return all.keys(); } public void readConfiguration() { } public void readConfiguration(java.io.InputStream i) { } public void reset() { } public String getProperty(String n) { return null; } public void checkAccess() { } }
