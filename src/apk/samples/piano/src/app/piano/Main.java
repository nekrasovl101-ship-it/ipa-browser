package app.piano;

import android.app.Activity;
import android.content.Context;
import android.graphics.*;
import android.media.*;
import android.os.*;
import android.util.SparseIntArray;
import android.view.*;
import android.widget.*;
import java.io.*;

/** A piano: SoundPool for the keys, MediaPlayer for the recorded tune. */
public class Main extends Activity {
  static final int RATE = 22050, WHITE = 14; static final int[] STEP = {0, 2, 4, 5, 7, 9, 11};
  static final int[] TUNE = {4, 4, 5, 7, 7, 5, 4, 2, 0, 0, 2, 4, 4, 2, 2};
  SoundPool pool; final int[] sounds = new int[25]; int loaded; MediaPlayer player; Button song; Keys keys;

  @Override protected void onCreate(Bundle b) {
    super.onCreate(b);
    LinearLayout root = new LinearLayout(this); root.setOrientation(LinearLayout.VERTICAL); root.setBackgroundColor(getColor(R.color.main));
    LinearLayout top = new LinearLayout(this); top.setGravity(Gravity.CENTER_VERTICAL); int p = dp(12); top.setPadding(p, 0, p, 0);
    TextView t = new TextView(this); t.setText(R.string.app); t.setTextSize(20); t.setTextColor(Color.WHITE); top.addView(t, new LinearLayout.LayoutParams(0, -2, 1));
    song = new Button(this); song.setText(R.string.song); song.setOnClickListener(v -> toggle()); top.addView(song);
    root.addView(top, new LinearLayout.LayoutParams(-1, dp(56))); root.addView(keys = new Keys(this), new LinearLayout.LayoutParams(-1, 0, 1)); setContentView(root);
    pool = new SoundPool.Builder().setMaxStreams(8).setAudioAttributes(new AudioAttributes.Builder().setUsage(AudioAttributes.USAGE_GAME).build()).build();
    pool.setOnLoadCompleteListener((s, id, st) -> { if (st == 0) loaded++; });
    new Thread(() -> { try { for (int i = 0; i < sounds.length; i++) { File f = new File(getCacheDir(), "n" + i + ".wav"); wav(f, note(i, 1.2)); sounds[i] = pool.load(f.getPath(), 1); } } catch (IOException e) { throw new RuntimeException(e); } }).start();
  }
  int dp(float v) { return Math.round(v * getResources().getDisplayMetrics().density); }

  static short[] note(int n, double sec) {
    double f = 261.63 * Math.pow(2, n / 12.0); short[] d = new short[(int) (RATE * sec)];
    for (int i = 0; i < d.length; i++) { double t = i / (double) RATE, w = 2 * Math.PI * f * t; d[i] = (short) (9000 * Math.min(1, t * 200) * Math.exp(-3.2 * t) * (Math.sin(w) + .4 * Math.sin(2 * w) + .15 * Math.sin(3 * w)) * Math.min(1, (sec - t) * 40)); }
    return d;
  }
  static void wav(File f, short[] d) throws IOException {
    java.nio.ByteBuffer b = java.nio.ByteBuffer.allocate(44 + d.length * 2).order(java.nio.ByteOrder.LITTLE_ENDIAN);
    b.put("RIFF".getBytes()).putInt(36 + d.length * 2).put("WAVEfmt ".getBytes()).putInt(16).putShort((short) 1).putShort((short) 1).putInt(RATE).putInt(RATE * 2).putShort((short) 2).putShort((short) 16).put("data".getBytes()).putInt(d.length * 2);
    for (short s : d) b.putShort(s); try (FileOutputStream o = new FileOutputStream(f)) { o.write(b.array()); }
  }

  void toggle() {
    if (player != null) { stop(); return; }
    try {
      int len = (int) (RATE * .4); short[] all = new short[len * TUNE.length + RATE]; for (int i = 0; i < TUNE.length; i++) { short[] n = note(TUNE[i], 1); for (int j = 0; j < n.length && i * len + j < all.length; j++) all[i * len + j] = (short) Math.max(-32768, Math.min(32767, all[i * len + j] + n[j])); }
      File f = new File(getCacheDir(), "tune.wav"); wav(f, all); player = new MediaPlayer(); player.setDataSource(f.getPath()); player.setOnCompletionListener(m -> stop()); player.prepare(); player.start(); song.setText(R.string.stop); keys.postInvalidateOnAnimation();
    } catch (IOException e) { Toast.makeText(this, e.getMessage(), Toast.LENGTH_LONG).show(); player = null; }
  }
  void stop() { if (player != null) { player.release(); player = null; } song.setText(R.string.song); keys.invalidate(); }
  @Override protected void onPause() { super.onPause(); stop(); }
  @Override protected void onDestroy() { super.onDestroy(); pool.release(); }

  class Keys extends View {
    final Paint p = new Paint(Paint.ANTI_ALIAS_FLAG); final SparseIntArray down = new SparseIntArray();
    Keys(Context c) { super(c); }
    float w() { return getWidth() / (float) WHITE; }
    int white(int i) { return i / 7 * 12 + STEP[i % 7]; }
    boolean black(int i) { int k = i % 7; return k != 2 && k != 6; }
    int hit(float x, float y) { float w = w(); if (y < getHeight() * .6f) for (int i = 0; i < WHITE - 1; i++) if (black(i) && Math.abs(x - (i + 1) * w) < w * .3f) return white(i) + 1; return white(Math.max(0, Math.min(WHITE - 1, (int) (x / w)))); }
    boolean lit(int n) { if (down.indexOfValue(n) >= 0) return true; if (player == null) return false; int i = player.getCurrentPosition() / 400; return i < TUNE.length && TUNE[i] == n && player.getCurrentPosition() % 400 < 330; }
    @Override protected void onDraw(Canvas c) {
      float w = w(), h = getHeight(), r = dp(5), g = dp(1);
      for (int i = 0; i < WHITE; i++) { boolean on = lit(white(i)); p.setShader(new LinearGradient(0, 0, 0, h, on ? 0xffffe0b2 : 0xffffffff, on ? 0xffffb74d : 0xffe6e2dc, Shader.TileMode.CLAMP)); c.drawRoundRect(i * w + g, -r, (i + 1) * w - g, h - dp(4), r, r, p); p.setShader(null); if (i % 7 == 0) { p.setColor(0xff8d8078); p.setTextSize(dp(13)); p.setTextAlign(Paint.Align.CENTER); c.drawText("C" + (4 + i / 7), i * w + w / 2, h - dp(14), p); } }
      for (int i = 0; i < WHITE - 1; i++) if (black(i)) { p.setColor(lit(white(i) + 1) ? 0xffb35c00 : 0xff211a17); c.drawRoundRect((i + 1) * w - w * .3f, -r, (i + 1) * w + w * .3f, h * .6f, r, r, p); }
      if (player != null) postInvalidateOnAnimation();
    }
    void press(int id, int n) { if (down.get(id, -1) == n) return; down.put(id, n); pool.play(sounds[n], 1, 1, 1, 0, 1); invalidate(); }
    @Override public boolean onTouchEvent(MotionEvent e) {
      int i = e.getActionIndex(); switch (e.getActionMasked()) { case MotionEvent.ACTION_DOWN: case MotionEvent.ACTION_POINTER_DOWN: press(e.getPointerId(i), hit(e.getX(i), e.getY(i))); break; case MotionEvent.ACTION_MOVE: for (int k = 0; k < e.getPointerCount(); k++) press(e.getPointerId(k), hit(e.getX(k), e.getY(k))); break; case MotionEvent.ACTION_POINTER_UP: down.delete(e.getPointerId(i)); invalidate(); break; default: down.clear(); invalidate(); } return true;
    }
  }
}
