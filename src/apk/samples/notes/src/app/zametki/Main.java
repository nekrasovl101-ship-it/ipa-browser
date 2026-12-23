package app.zametki;

import android.app.Activity; import android.app.AlertDialog; import android.content.*; import android.os.Bundle; import android.view.*; import android.widget.*; import java.util.*; import org.json.*;

/** List of notes kept in SharedPreferences as JSON. */
public class Main extends Activity {
  final List<String[]> notes = new ArrayList<>(); BaseAdapter ad; SharedPreferences sp;

  @Override protected void onCreate(Bundle b) {
    super.onCreate(b); setContentView(R.layout.main); sp = getSharedPreferences("notes", MODE_PRIVATE); load();
    ListView l = findViewById(R.id.list); l.setEmptyView(findViewById(R.id.empty));
    l.setAdapter(ad = new BaseAdapter() {
      public int getCount() { return notes.size(); } public Object getItem(int i) { return notes.get(i); } public long getItemId(int i) { return i; }
      public View getView(int i, View v, ViewGroup p) { if (v == null) v = getLayoutInflater().inflate(R.layout.row, p, false); ((TextView) v.findViewById(R.id.title)).setText(notes.get(i)[0]); ((TextView) v.findViewById(R.id.text)).setText(notes.get(i)[1]); return v; }
    });
    l.setOnItemClickListener((a, v, i, id) -> edit(i));
    l.setOnItemLongClickListener((a, v, i, id) -> { new AlertDialog.Builder(this).setTitle("Удалить заметку?").setMessage(notes.get(i)[0]).setNegativeButton(android.R.string.cancel, null).setPositiveButton("Удалить", (d, w) -> { notes.remove(i); store(); }).show(); return true; });
    count();
  }

  void load() {
    String s = sp.getString("all", null); if (s == null) { notes.add(new String[] { "Добро пожаловать", "Это приложение для Android, и оно работает прямо в браузере." }); notes.add(new String[] { "Как удалить", "Подержите палец на заметке." }); return; }
    try { JSONArray a = new JSONArray(s); for (int i = 0; i < a.length(); i++) { JSONObject o = a.getJSONObject(i); notes.add(new String[] { o.getString("t"), o.optString("x") }); } } catch (JSONException e) { throw new RuntimeException(e); }
  }
  void store() {
    JSONArray a = new JSONArray(); try { for (String[] n : notes) a.put(new JSONObject().put("t", n[0]).put("x", n[1])); } catch (JSONException e) { throw new RuntimeException(e); }
    sp.edit().putString("all", a.toString()).apply(); ad.notifyDataSetChanged(); count();
  }
  void count() { getActionBar().setSubtitle(getResources().getQuantityString(R.plurals.count, notes.size(), notes.size())); }
  void edit(int i) { Intent n = new Intent(this, Edit.class).putExtra("i", i); if (i >= 0) n.putExtra("n", notes.get(i)); startActivityForResult(n, 1); }

  @Override protected void onActivityResult(int r, int c, Intent d) {
    if (c != RESULT_OK) return; int i = d.getIntExtra("i", -1); String[] n = d.getStringArrayExtra("n"); if (i < 0) notes.add(n); else notes.set(i, n); store(); Toast.makeText(this, "Сохранено", Toast.LENGTH_SHORT).show();
  }
  @Override public boolean onCreateOptionsMenu(Menu m) { getMenuInflater().inflate(R.menu.main, m); return true; }
  @Override public boolean onOptionsItemSelected(MenuItem i) {
    int id = i.getItemId(); if (id == R.id.add) edit(-1); else if (id == R.id.game) startActivity(new Intent(this, Game.class)); else if (id == R.id.controls) startActivity(new Intent(this, Controls.class));
    else if (id == R.id.about) new AlertDialog.Builder(this).setTitle(R.string.app).setMessage("Пример приложения: Java, обычные классы Android, без сторонних библиотек.").setPositiveButton(android.R.string.ok, null).show(); else return super.onOptionsItemSelected(i); return true;
  }
}
