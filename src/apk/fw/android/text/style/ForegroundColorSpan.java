package android.text.style;
import android.text.TextPaint;
public class ForegroundColorSpan extends CharacterStyle implements UpdateAppearance { private final int c; public ForegroundColorSpan(int c) { this.c = c; } public int getForegroundColor() { return c; } public void updateDrawState(TextPaint p) { p.setColor(c); } }
