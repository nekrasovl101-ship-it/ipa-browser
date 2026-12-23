package android.app;
import android.content.res.*;
/** A context that only knows its resources. */
public final class ResContext extends android.content.ContextWrapper { private final Resources r; private final Resources.Theme t; public ResContext(Resources r, Resources.Theme t) { super(Application.app); this.r = r; this.t = t; } public Resources getResources() { return r; } public Resources.Theme getTheme() { return t != null ? t : r.newTheme(); } }
