package android.widget;
import android.content.Context; import android.util.AttributeSet;
public class Button extends TextView { public Button(Context c) { this(c, null); } public Button(Context c, AttributeSet a) { this(c, a, android.R.attr.buttonStyle); } public Button(Context c, AttributeSet a, int d) { this(c, a, d, 0); } public Button(Context c, AttributeSet a, int d, int r) { super(c, a, d, r); } public CharSequence getAccessibilityClassName() { return Button.class.getName(); } }
