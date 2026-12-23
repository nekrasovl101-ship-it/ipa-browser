package java.text;

public final class Normalizer { private Normalizer() { } public enum Form { NFD, NFC, NFKD, NFKC } public static String normalize(CharSequence s, Form f) { return go(s.toString(), f.name()); } public static boolean isNormalized(CharSequence s, Form f) { return normalize(s, f).equals(s.toString()); } private static native String go(String s, String f); }
