package android.database.sqlite;

public abstract class SQLiteClosable implements java.io.Closeable { private int n = 1; protected abstract void onAllReferencesReleased(); protected void onAllReferencesReleasedFromContainer() { onAllReferencesReleased(); } public void acquireReference() { if (n <= 0) throw new IllegalStateException("attempt to re-open an already-closed object: " + this); n++; } public void releaseReference() { if (--n == 0) onAllReferencesReleased(); } public void releaseReferenceFromContainer() { releaseReference(); } public void close() { if (n > 0) releaseReference(); } }
