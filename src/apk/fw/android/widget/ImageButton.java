package android.widget;
import android.content.Context; import android.util.AttributeSet;
public class ImageButton extends ImageView { public ImageButton(Context c) { this(c, null); } public ImageButton(Context c, AttributeSet a) { this(c, a, android.R.attr.imageButtonStyle); } public ImageButton(Context c, AttributeSet a, int d) { this(c, a, d, 0); } public ImageButton(Context c, AttributeSet a, int d, int r) { super(c, a, d, r); setFocusable(true); } public CharSequence getAccessibilityClassName() { return ImageButton.class.getName(); } }
