package android.os;

public interface Parcelable { int PARCELABLE_WRITE_RETURN_VALUE = 1, CONTENTS_FILE_DESCRIPTOR = 1; int describeContents(); void writeToParcel(Parcel p, int f); interface Creator<T> { T createFromParcel(Parcel p); T[] newArray(int n); } interface ClassLoaderCreator<T> extends Creator<T> { T createFromParcel(Parcel p, ClassLoader c); } }
