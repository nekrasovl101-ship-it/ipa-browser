package org.xmlpull.v1;

public class XmlPullParserException extends Exception { protected Throwable detail; protected int row = -1, column = -1; public XmlPullParserException(String s) { super(s); } public XmlPullParserException(String m, XmlPullParser p, Throwable c) { super(m); detail = c; if (p != null) row = p.getLineNumber(); } public Throwable getDetail() { return detail; } public int getLineNumber() { return row; } public int getColumnNumber() { return column; } }
