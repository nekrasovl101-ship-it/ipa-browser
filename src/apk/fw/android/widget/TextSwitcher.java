package android.widget;
import android.content.Context; import android.util.AttributeSet;
public class TextSwitcher extends ViewSwitcher { public TextSwitcher(Context c) { super(c); } public TextSwitcher(Context c, AttributeSet a) { super(c, a); } public void setText(CharSequence t) { ((TextView) getNextView()).setText(t); showNext(); } public void setCurrentText(CharSequence t) { ((TextView) getCurrentView()).setText(t); } }
