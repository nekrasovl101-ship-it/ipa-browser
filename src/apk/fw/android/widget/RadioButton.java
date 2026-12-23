package android.widget;
import android.content.Context; import android.util.AttributeSet;
public class RadioButton extends CompoundButton { public RadioButton(Context c) { this(c, null); } public RadioButton(Context c, AttributeSet a) { this(c, a, android.R.attr.radioButtonStyle); } public RadioButton(Context c, AttributeSet a, int d) { this(c, a, d, 0); } public RadioButton(Context c, AttributeSet a, int d, int r) { super(c, a, d, r); } public void toggle() { if (!isChecked()) super.toggle(); } public CharSequence getAccessibilityClassName() { return RadioButton.class.getName(); } }
