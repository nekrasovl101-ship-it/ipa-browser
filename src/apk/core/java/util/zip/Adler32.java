package java.util.zip;

import java.nio.ByteBuffer;

public class Adler32 implements Checksum { private int c = 1; public Adler32() { } private static native int up(int c, byte[] b, int o, int n); public void update(int b) { c = up(c, new byte[] { (byte) b }, 0, 1); } public void update(byte[] b, int o, int n) { if (o < 0 || n < 0 || o > b.length - n) throw new ArrayIndexOutOfBoundsException(); c = up(c, b, o, n); } public void update(byte[] b) { c = up(c, b, 0, b.length); } public void update(ByteBuffer b) { byte[] t = new byte[b.remaining()]; b.get(t); update(t); } public void reset() { c = 1; } public long getValue() { return c & 0xffffffffL; } }
