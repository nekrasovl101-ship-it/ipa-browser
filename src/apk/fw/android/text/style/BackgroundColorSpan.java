package android.text.style;
import android.text.TextPaint;
public class BackgroundColorSpan extends CharacterStyle implements UpdateAppearance { private final int c; public BackgroundColorSpan(int c) { this.c = c; } public int getBackgroundColor() { return c; } public void updateDrawState(TextPaint p) { p.bgColor = c; } }
