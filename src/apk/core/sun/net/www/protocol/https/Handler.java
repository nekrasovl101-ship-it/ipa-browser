package sun.net.www.protocol.https;

import java.net.*;

public class Handler extends URLStreamHandler { protected int getDefaultPort() { return 443; } protected URLConnection openConnection(URL u) { return new Conn(u); } protected URLConnection openConnection(URL u, Proxy p) { return new Conn(u); } }
