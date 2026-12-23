package android.app;
import java.util.*;
public final class NotificationChannelGroup { private final String i; private final CharSequence n; private String d; public NotificationChannelGroup(String i, CharSequence n) { this.i = i; this.n = n; } public String getId() { return i; } public CharSequence getName() { return n; } public String getDescription() { return d; } public void setDescription(String s) { d = s; } public List<NotificationChannel> getChannels() { return new ArrayList<>(); } public boolean isBlocked() { return false; } }
