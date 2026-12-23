package sun.nio.ch;

import java.io.*; import java.nio.*; import java.nio.channels.*;

public class ChannelInputStream extends InputStream { private final ReadableByteChannel c; public ChannelInputStream(ReadableByteChannel c) { this.c = c; } public int read() throws IOException { byte[] b = new byte[1]; return read(b, 0, 1) < 1 ? -1 : b[0] & 255; } public int read(byte[] b, int o, int n) throws IOException { java.util.Objects.checkFromIndexSize(o, n, b.length); return n == 0 ? 0 : c.read(ByteBuffer.wrap(b, o, n)); } public int available() throws IOException { if (c instanceof SeekableByteChannel) { SeekableByteChannel s = (SeekableByteChannel) c; return (int) Math.max(0, s.size() - s.position()); } return 0; } public void close() throws IOException { c.close(); } }
