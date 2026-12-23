package android.app;
import android.os.LocaleList;
public class LocaleManager { LocaleManager() { } public LocaleList getApplicationLocales() { return LocaleList.getEmptyLocaleList(); } public LocaleList getApplicationLocales(String p) { return LocaleList.getEmptyLocaleList(); } public LocaleList getSystemLocales() { return LocaleList.getDefault(); } public void setApplicationLocales(LocaleList l) { } }
