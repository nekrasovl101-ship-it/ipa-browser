package com.android.org.conscrypt;

/** Old HTTP libraries look for this class by name to know that they run on Android. */
public abstract class OpenSSLSocketImpl { public void setUseSessionTickets(boolean b) { } public void setHostname(String s) { } public byte[] getAlpnSelectedProtocol() { return null; } public void setAlpnProtocols(byte[] b) { } }
