package java.util.logging;

import java.util.*; import java.util.function.Supplier;

@FunctionalInterface public interface Filter { boolean isLoggable(LogRecord r); }
