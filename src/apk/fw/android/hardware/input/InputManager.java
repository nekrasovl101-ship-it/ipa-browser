package android.hardware.input;

public final class InputManager { public InputManager() { } public int[] getInputDeviceIds() { return new int[0]; } public android.view.InputDevice getInputDevice(int i) { return null; } public void registerInputDeviceListener(InputDeviceListener l, android.os.Handler h) { } public void unregisterInputDeviceListener(InputDeviceListener l) { } public interface InputDeviceListener { void onInputDeviceAdded(int i); void onInputDeviceRemoved(int i); void onInputDeviceChanged(int i); } }
