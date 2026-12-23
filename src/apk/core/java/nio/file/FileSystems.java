package java.nio.file;

import java.net.URI; import java.util.Map;

public final class FileSystems { private FileSystems() { } public static FileSystem getDefault() { return sun.nio.fs.MemFs.FS; } public static FileSystem getFileSystem(URI u) { return getDefault(); } public static FileSystem newFileSystem(URI u, Map<String, ?> e) { throw new ProviderNotFoundException(); } public static FileSystem newFileSystem(URI u, Map<String, ?> e, ClassLoader l) { throw new ProviderNotFoundException(); } public static FileSystem newFileSystem(Path p, ClassLoader l) { throw new ProviderNotFoundException("Provider not found"); } public static FileSystem newFileSystem(Path p, Map<String, ?> e) { throw new ProviderNotFoundException(); } public static FileSystem newFileSystem(Path p) { throw new ProviderNotFoundException(); } public static FileSystem newFileSystem(Path p, Map<String, ?> e, ClassLoader l) { throw new ProviderNotFoundException(); } }
