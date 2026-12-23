package android.net;

public class Network { Network() { } public long getNetworkHandle() { return 100; } public String toString() { return "100"; } public java.net.URLConnection openConnection(java.net.URL u) throws java.io.IOException { return u.openConnection(); } public java.net.InetAddress[] getAllByName(String h) throws java.net.UnknownHostException { return java.net.InetAddress.getAllByName(h); } public javax.net.SocketFactory getSocketFactory() { return javax.net.SocketFactory.getDefault(); } }
