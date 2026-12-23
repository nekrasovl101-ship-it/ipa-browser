package app.zametki;

import android.app.*; import android.os.*; import android.view.View; import android.widget.*;

public class Controls extends Activity {
  TextView out; void say(String s) { out.setText(s); }
  @Override protected void onCreate(Bundle b) {
    super.onCreate(b); setContentView(R.layout.controls); out = findViewById(R.id.out); getActionBar().setDisplayHomeAsUpEnabled(true);
    this.<CheckBox>findViewById(R.id.check).setOnCheckedChangeListener((v, c) -> say(c ? "Флажок стоит" : "Флажок снят")); this.<Switch>findViewById(R.id.sw).setOnCheckedChangeListener((v, c) -> say(c ? "Включено" : "Выключено")); this.<RadioGroup>findViewById(R.id.radio).setOnCheckedChangeListener((g, id) -> say(id == R.id.r1 ? "Чай" : "Кофе"));
    ProgressBar bar = findViewById(R.id.bar); this.<SeekBar>findViewById(R.id.seek).setOnSeekBarChangeListener(new SeekBar.OnSeekBarChangeListener() { public void onProgressChanged(SeekBar s, int p, boolean u) { bar.setProgress(p); say("Ползунок: " + p); } public void onStartTrackingTouch(SeekBar s) { } public void onStopTrackingTouch(SeekBar s) { } });
    this.<Spinner>findViewById(R.id.spin).setOnItemSelectedListener(new AdapterView.OnItemSelectedListener() { boolean first = true; public void onItemSelected(AdapterView<?> a, View v, int p, long id) { if (!first) say("Цвет: " + a.getItemAtPosition(p)); first = false; } public void onNothingSelected(AdapterView<?> a) { } });
    boolean[] on = new boolean[4]; findViewById(R.id.dlg).setOnClickListener(v -> new AlertDialog.Builder(this).setTitle("Любимые цвета").setMultiChoiceItems(R.array.colors, on, (d, i, c) -> on[i] = c).setPositiveButton("Готово", (d, w) -> { int n = 0; for (boolean q : on) if (q) n++; say("Выбрано цветов: " + n); }).show());
    findViewById(R.id.date).setOnClickListener(v -> new DatePickerDialog(this, (p, y, m, d) -> say(String.format("Дата: %02d.%02d.%d", d, m + 1, y)), 2026, 0, 1).show());
    findViewById(R.id.toast).setOnClickListener(v -> new Thread(() -> { try { Thread.sleep(300); } catch (InterruptedException e) { return; } runOnUiThread(() -> Toast.makeText(this, "Ответ из фонового потока", Toast.LENGTH_SHORT).show()); }).start());
  }
  @Override public boolean onNavigateUp() { finish(); return true; }
}
