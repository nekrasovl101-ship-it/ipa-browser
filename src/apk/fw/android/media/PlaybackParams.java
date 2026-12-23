package android.media;

public final class PlaybackParams implements android.os.Parcelable { private float s = 1, p = 1; public PlaybackParams() { } public PlaybackParams allowDefaults() { return this; } public PlaybackParams setSpeed(float x) { s = x; return this; } public float getSpeed() { return s; } public PlaybackParams setPitch(float x) { p = x; return this; } public float getPitch() { return p; } public PlaybackParams setAudioFallbackMode(int m) { return this; } public int describeContents() { return 0; } public void writeToParcel(android.os.Parcel q, int f) { } }
