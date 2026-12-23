package android.text.style;
import android.text.TextPaint;
public abstract class ClickableSpan extends CharacterStyle implements UpdateAppearance { public ClickableSpan() { } public abstract void onClick(android.view.View v); public void updateDrawState(TextPaint p) { p.setColor(p.linkColor); p.setUnderlineText(true); } }
