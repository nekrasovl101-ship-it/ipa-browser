package java.util.logging;

import java.util.*; import java.util.function.Supplier;

public class ConsoleHandler extends StreamHandler { public ConsoleHandler() { setOutputStream(System.err); } public void publish(LogRecord r) { super.publish(r); flush(); } }
