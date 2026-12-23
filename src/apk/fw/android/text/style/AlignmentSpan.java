package android.text.style;
import android.text.Layout;
public interface AlignmentSpan extends ParagraphStyle { Layout.Alignment getAlignment(); class Standard implements AlignmentSpan { private final Layout.Alignment a; public Standard(Layout.Alignment a) { this.a = a; } public Layout.Alignment getAlignment() { return a; } } }
