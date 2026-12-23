package android.text;

public interface Spannable extends Spanned { void setSpan(Object o, int a, int b, int f); void removeSpan(Object o); default void removeSpan(Object o, int f) { removeSpan(o); } class Factory { private static final Factory F = new Factory(); public Factory() { } public static Factory getInstance() { return F; } public Spannable newSpannable(CharSequence s) { return new SpannableString(s); } } }
