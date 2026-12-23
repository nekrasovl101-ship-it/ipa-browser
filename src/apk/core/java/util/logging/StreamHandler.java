package java.util.logging;

import java.util.*; import java.util.function.Supplier;

public class StreamHandler extends Handler { private java.io.OutputStream o; public StreamHandler() { setFormatter(new SimpleFormatter()); setLevel(Level.INFO); } public StreamHandler(java.io.OutputStream o, Formatter f) { this(); setFormatter(f); this.o = o; } protected void setOutputStream(java.io.OutputStream x) { o = x; } public synchronized void publish(LogRecord r) { if (o != null && isLoggable(r)) try { o.write(getFormatter().format(r).getBytes(java.nio.charset.StandardCharsets.UTF_8)); } catch (java.io.IOException e) { reportError(null, e, 1); } } public void flush() { if (o != null) try { o.flush(); } catch (java.io.IOException e) { } } public void close() { flush(); } }
