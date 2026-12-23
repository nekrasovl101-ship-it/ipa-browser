package android.widget;
import android.view.*; import android.database.DataSetObserver;
public interface Adapter { int IGNORE_ITEM_VIEW_TYPE = -1, NO_SELECTION = Integer.MIN_VALUE; void registerDataSetObserver(DataSetObserver o); void unregisterDataSetObserver(DataSetObserver o); int getCount(); Object getItem(int p); long getItemId(int p); boolean hasStableIds(); View getView(int p, View c, ViewGroup g); int getItemViewType(int p); int getViewTypeCount(); boolean isEmpty(); default CharSequence[] getAutofillOptions() { return null; } }
