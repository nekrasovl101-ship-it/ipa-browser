package android.os;

public class ResultReceiver implements Parcelable { private final Handler h; public ResultReceiver(Handler h) { this.h = h; } public void send(int c, Bundle b) { if (h != null) h.post(() -> onReceiveResult(c, b)); else onReceiveResult(c, b); } protected void onReceiveResult(int c, Bundle b) { } public int describeContents() { return 0; } public void writeToParcel(Parcel p, int f) { } }
