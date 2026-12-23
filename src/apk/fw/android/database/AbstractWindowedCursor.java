package android.database;

public abstract class AbstractWindowedCursor extends AbstractCursor { protected CursorWindow mWindow; public CursorWindow getWindow() { return mWindow; } public void setWindow(CursorWindow w) { mWindow = w; } public boolean hasWindow() { return mWindow != null; } public boolean isBlob(int c) { return getType(c) == FIELD_TYPE_BLOB; } public boolean isString(int c) { return getType(c) == FIELD_TYPE_STRING; } public boolean isLong(int c) { return getType(c) == FIELD_TYPE_INTEGER; } public boolean isFloat(int c) { return getType(c) == FIELD_TYPE_FLOAT; } }
