package android.database.sqlite;
import android.database.Cursor;
public interface SQLiteCursorDriver { Cursor query(SQLiteDatabase.CursorFactory f, String[] a); void cursorDeactivated(); void cursorRequeried(Cursor c); void cursorClosed(); void setBindArguments(String[] a); }
