package android.text.method;

public class ArrowKeyMovementMethod extends BaseMovementMethod { private static ArrowKeyMovementMethod i; public static MovementMethod getInstance() { return i == null ? i = new ArrowKeyMovementMethod() : i; } public boolean canSelectArbitrarily() { return true; } }
