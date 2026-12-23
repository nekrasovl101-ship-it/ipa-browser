package web;

import java.util.Properties;

/** The java.security settings. */
final class Sec { static Properties props() { Properties p = new Properties(); String[] s = { "security.provider.1", "SunJCE", "security.provider.2", "SunRsaSign", "keystore.type", "BKS", "ssl.TrustManagerFactory.algorithm", "PKIX", "ssl.KeyManagerFactory.algorithm", "PKIX", "securerandom.source", "file:/dev/random", "networkaddress.cache.ttl", "600", "crypto.policy", "unlimited" }; for (int i = 0; i < s.length; i += 2) p.setProperty(s[i], s[i + 1]); return p; } }
