package android.text.style;
import android.text.TextPaint;
public abstract class CharacterStyle { public CharacterStyle() { } public abstract void updateDrawState(TextPaint p); public CharacterStyle getUnderlying() { return this; } public static CharacterStyle wrap(CharacterStyle s) { return new CharacterStyle() { public void updateDrawState(TextPaint p) { s.updateDrawState(p); } }; } }
