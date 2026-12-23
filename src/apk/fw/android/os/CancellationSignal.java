package android.os;

public final class CancellationSignal { private boolean c; private OnCancelListener l; public interface OnCancelListener { void onCancel(); } public CancellationSignal() { } public boolean isCanceled() { return c; } public void throwIfCanceled() { if (c) throw new OperationCanceledException(); } public void cancel() { if (c) return; c = true; if (l != null) l.onCancel(); } public void setOnCancelListener(OnCancelListener x) { l = x; if (c && x != null) x.onCancel(); } }
