package android.text.style;
import android.text.TextPaint;
public class StrikethroughSpan extends CharacterStyle implements UpdateAppearance { public StrikethroughSpan() { } public void updateDrawState(TextPaint p) { p.setStrikeThruText(true); } }
