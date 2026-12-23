package android.content;
import android.net.Uri;
public class ContentUris { public ContentUris() { } public static long parseId(Uri u) { String s = u.getLastPathSegment(); return s == null ? -1 : Long.parseLong(s); } public static Uri.Builder appendId(Uri.Builder b, long i) { return b.appendEncodedPath(String.valueOf(i)); } public static Uri withAppendedId(Uri u, long i) { return appendId(u.buildUpon(), i).build(); } }
