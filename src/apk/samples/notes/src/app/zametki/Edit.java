package app.zametki;

import android.app.Activity; import android.content.Intent; import android.os.Bundle; import android.widget.*;

public class Edit extends Activity {
  @Override protected void onCreate(Bundle b) {
    super.onCreate(b); setContentView(R.layout.edit); getActionBar().setDisplayHomeAsUpEnabled(true); EditText t = findViewById(R.id.title), x = findViewById(R.id.text); String[] n = getIntent().getStringArrayExtra("n"); if (n != null && b == null) { t.setText(n[0]); x.setText(n[1]); }
    findViewById(R.id.save).setOnClickListener(v -> { if (t.length() == 0) { t.setError("Введите название"); return; } setResult(RESULT_OK, new Intent().putExtra("i", getIntent().getIntExtra("i", -1)).putExtra("n", new String[] { t.getText().toString(), x.getText().toString() })); finish(); });
  }
  @Override public boolean onNavigateUp() { finish(); return true; }
}
