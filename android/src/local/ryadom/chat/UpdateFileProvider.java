package local.ryadom.chat;

import android.content.ContentProvider;
import android.content.ContentValues;
import android.database.Cursor;
import android.net.Uri;
import android.os.ParcelFileDescriptor;

import java.io.File;
import java.io.FileNotFoundException;

/** Minimal read-only provider; avoids an AndroidX dependency for one APK file. */
public final class UpdateFileProvider extends ContentProvider {
 static final String AUTHORITY = "local.ryadom.chat.updates";

 @Override public boolean onCreate() { return true; }

 @Override public ParcelFileDescriptor openFile(Uri uri, String mode) throws FileNotFoundException {
  String name = uri.getLastPathSegment();
  if (name == null || !name.matches("[A-Za-z0-9._-]{1,120}")) throw new FileNotFoundException("Некорректное имя обновления");
  File file = new File(new File(getContext().getCacheDir(), "updates"), name);
  if (!file.isFile()) throw new FileNotFoundException("Обновление не найдено");
  return ParcelFileDescriptor.open(file, ParcelFileDescriptor.MODE_READ_ONLY);
 }

 @Override public String getType(Uri uri) { return "application/vnd.android.package-archive"; }
 @Override public Cursor query(Uri uri, String[] projection, String selection, String[] selectionArgs, String sortOrder) { return null; }
 @Override public Uri insert(Uri uri, ContentValues values) { return null; }
 @Override public int delete(Uri uri, String selection, String[] selectionArgs) { return 0; }
 @Override public int update(Uri uri, ContentValues values, String selection, String[] selectionArgs) { return 0; }
}
