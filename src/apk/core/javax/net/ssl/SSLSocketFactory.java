package javax.net.ssl;

import java.io.*; import java.net.*;

public abstract class SSLSocketFactory extends javax.net.SocketFactory { public SSLSocketFactory() { } public static javax.net.SocketFactory getDefault() { return web.Net.Fact.F; } public abstract String[] getDefaultCipherSuites(); public abstract String[] getSupportedCipherSuites(); public abstract Socket createSocket(Socket s, String h, int p, boolean c) throws IOException; public Socket createSocket(Socket s, InputStream i, boolean c) throws IOException { throw new UnsupportedOperationException(); } }
