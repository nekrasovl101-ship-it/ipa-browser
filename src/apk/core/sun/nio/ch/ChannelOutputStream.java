package sun.nio.ch;

import java.io.*; import java.nio.*; import java.nio.channels.*;

public class ChannelOutputStream extends OutputStream { private final WritableByteChannel c; public ChannelOutputStream(WritableByteChannel c) { this.c = c; } public void write(int b) throws IOException { write(new byte[] { (byte) b }, 0, 1); } public void write(byte[] b, int o, int n) throws IOException { ByteBuffer q = ByteBuffer.wrap(b, o, n); while (q.hasRemaining()) c.write(q); } public void close() throws IOException { c.close(); } }
