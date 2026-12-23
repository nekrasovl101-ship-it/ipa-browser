package android.text.method;
import android.text.Editable; import android.view.KeyEvent; import android.view.View;
public abstract class BaseKeyListener extends MetaKeyKeyListener implements KeyListener { public BaseKeyListener() { } public boolean backspace(View v, Editable e, int k, KeyEvent x) { return false; } public boolean forwardDelete(View v, Editable e, int k, KeyEvent x) { return false; } public boolean onKeyDown(View v, Editable e, int k, KeyEvent x) { return false; } public boolean onKeyOther(View v, Editable e, KeyEvent x) { return false; } }
