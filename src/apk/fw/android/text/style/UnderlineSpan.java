package android.text.style;
import android.text.TextPaint;
public class UnderlineSpan extends CharacterStyle implements UpdateAppearance { public UnderlineSpan() { } public void updateDrawState(TextPaint p) { p.setUnderlineText(true); } }
