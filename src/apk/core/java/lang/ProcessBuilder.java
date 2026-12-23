package java.lang;

import java.io.*; import java.util.*;

/** There are no other programs to run here. */
public final class ProcessBuilder { private List<String> c; private Map<String, String> e = new HashMap<>(); private File d; private boolean r; public ProcessBuilder(List<String> c) { this.c = Objects.requireNonNull(c); } public ProcessBuilder(String... c) { this.c = new ArrayList<>(Arrays.asList(c)); } public ProcessBuilder command(List<String> x) { c = x; return this; } public ProcessBuilder command(String... x) { c = new ArrayList<>(Arrays.asList(x)); return this; } public List<String> command() { return c; } public Map<String, String> environment() { return e; } public File directory() { return d; } public ProcessBuilder directory(File f) { d = f; return this; } public boolean redirectErrorStream() { return r; } public ProcessBuilder redirectErrorStream(boolean x) { r = x; return this; } public Process start() throws IOException { throw new IOException("Cannot run program \"" + (c.isEmpty() ? "" : c.get(0)) + "\": error=13, Permission denied"); } }
