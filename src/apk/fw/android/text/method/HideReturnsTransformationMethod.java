package android.text.method;
import android.view.View; import android.graphics.Rect;
public class HideReturnsTransformationMethod implements TransformationMethod { private static HideReturnsTransformationMethod i; public static HideReturnsTransformationMethod getInstance() { return i == null ? i = new HideReturnsTransformationMethod() : i; } public CharSequence getTransformation(CharSequence s, View v) { return s; } public void onFocusChanged(View v, CharSequence s, boolean f, int d, Rect r) { } }
