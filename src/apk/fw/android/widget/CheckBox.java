package android.widget;
import android.content.Context; import android.util.AttributeSet;
public class CheckBox extends CompoundButton { public CheckBox(Context c) { this(c, null); } public CheckBox(Context c, AttributeSet a) { this(c, a, android.R.attr.checkboxStyle); } public CheckBox(Context c, AttributeSet a, int d) { this(c, a, d, 0); } public CheckBox(Context c, AttributeSet a, int d, int r) { super(c, a, d, r); } public CharSequence getAccessibilityClassName() { return CheckBox.class.getName(); } }
