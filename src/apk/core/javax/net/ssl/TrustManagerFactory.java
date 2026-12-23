package javax.net.ssl;

import java.security.*;

public class TrustManagerFactory { private final String a; protected TrustManagerFactory(TrustManagerFactorySpi s, Provider p, String a) { this.a = a; } public static final String getDefaultAlgorithm() { return "PKIX"; } public static final TrustManagerFactory getInstance(String a) { return new TrustManagerFactory(null, null, a); } public static final TrustManagerFactory getInstance(String a, String p) { return getInstance(a); } public static final TrustManagerFactory getInstance(String a, Provider p) { return getInstance(a); } public final String getAlgorithm() { return a; } public final Provider getProvider() { return null; } public final void init(KeyStore k) { } public final void init(ManagerFactoryParameters p) { } public final TrustManager[] getTrustManagers() { return new TrustManager[] { new web.Net.Trust() }; } }
