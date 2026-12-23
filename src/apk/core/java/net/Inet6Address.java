package java.net;

public final class Inet6Address extends InetAddress { Inet6Address(String h, byte[] b) { super(h, b); } public static Inet6Address getByAddress(String h, byte[] b, int s) throws UnknownHostException { return new Inet6Address(h, b.clone()); } public int getScopeId() { return 0; } public NetworkInterface getScopedInterface() { return null; } public boolean isIPv4CompatibleAddress() { return false; } }
