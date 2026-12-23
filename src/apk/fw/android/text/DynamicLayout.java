package android.text;

public class DynamicLayout extends StaticLayout { public DynamicLayout(CharSequence s, TextPaint p, int w, Alignment a, float m, float d, boolean pad) { super(s, p, w, a, m, d, pad); } public DynamicLayout(CharSequence s, CharSequence x, TextPaint p, int w, Alignment a, float m, float d, boolean pad) { super(x, p, w, a, m, d, pad); } public DynamicLayout(CharSequence s, CharSequence x, TextPaint p, int w, Alignment a, float m, float d, boolean pad, TextUtils.TruncateAt e, int ew) { super(x, 0, x.length(), p, w, a, m, d, pad, e, ew); } }
