package android.view;

public abstract class InputEvent implements android.os.Parcelable { public abstract int getDeviceId(); public abstract InputDevice getDevice(); public abstract int getSource(); public boolean isFromSource(int s) { return (getSource() & s) == s; } public abstract long getEventTime(); }
