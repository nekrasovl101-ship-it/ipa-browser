package android.graphics.drawable;

public class AnimatedStateListDrawable extends StateListDrawable { public AnimatedStateListDrawable() { } public void addState(int[] s, Drawable d, int id) { addState(s, d); } public <T extends Drawable & Animatable> void addTransition(int f, int t, T d, boolean r) { } }
