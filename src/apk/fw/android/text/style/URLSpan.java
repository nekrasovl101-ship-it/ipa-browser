package android.text.style;

public class URLSpan extends ClickableSpan { private final String u; public URLSpan(String u) { this.u = u; } public String getURL() { return u; } public void onClick(android.view.View v) { v.getContext().startActivity(new android.content.Intent("android.intent.action.VIEW", android.net.Uri.parse(u))); } }
