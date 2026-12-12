package local.ryadom.chat;

import android.app.Activity;
import android.app.AlertDialog;
import android.app.ProgressDialog;
import android.content.Intent;
import android.content.pm.PackageInfo;
import android.content.pm.PackageManager;
import android.content.pm.Signature;
import android.net.Uri;
import android.os.Build;
import android.provider.Settings;

import org.json.JSONObject;

import java.io.BufferedInputStream;
import java.io.File;
import java.io.FileOutputStream;
import java.io.InputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.security.MessageDigest;
import java.util.HashSet;
import java.util.Locale;
import java.util.Set;

/** Android-only updater: metadata, signed APK download, same-signer verification, installer handoff. */
final class AndroidUpdater {
 private static final String MANIFEST = "https://github.com/Eugene-doc/ryadom/releases/latest/download/update.json";
 private static final long CHECK_INTERVAL_MS = 24L * 60 * 60 * 1000;
 private static volatile boolean checking;
 private static String pendingApk;

 private AndroidUpdater() {}

 static void check(final MainActivity activity, final boolean manual) {
  if (checking) {
   if (manual) activity.toast("Проверка уже выполняется");
   return;
  }
  long last = activity.getSharedPreferences("ryadom", Activity.MODE_PRIVATE).getLong("update_last_check", 0);
  if (!manual && System.currentTimeMillis() - last < CHECK_INTERVAL_MS) return;
  checking = true;
  if (manual) activity.setUpdateStatus("Проверяем обновления…");
  activity.io.execute(() -> {
   try {
    JSONObject root = null;
    for (int attempt = 0; attempt < 3; attempt++) {
     try { root = new JSONObject(fetch(MANIFEST)); break; }
     catch (Exception retry) { if (attempt == 2) throw retry; try { Thread.sleep(350L * (attempt + 1)); } catch (InterruptedException interrupted) { Thread.currentThread().interrupt(); throw retry; } }
    }
    JSONObject android = root.optJSONObject("android");
    if (android == null) {
     if (manual) activity.toast("В манифесте пока нет Android-обновления");
     if (manual) activity.setUpdateStatus("Нет данных об обновлении Android");
     return;
    }
    int versionCode = android.optInt("versionCode", 0);
    String versionName = android.optString("versionName", "");
    String file = android.optString("file", "");
    String url = android.optString("url", "");
    String sha256 = android.optString("sha256", "").toLowerCase(Locale.ROOT);
    long size = android.optLong("size", 0);
    int current = currentVersionCode(activity);
    if (versionCode <= current || file.isEmpty() || url.isEmpty() || !sha256.matches("[0-9a-f]{64}")) {
     activity.getSharedPreferences("ryadom", Activity.MODE_PRIVATE).edit().putLong("update_last_check", System.currentTimeMillis()).apply();
     if (manual) activity.toast("Установлена последняя версия BesideBox");
     if (manual) activity.setUpdateStatus("Установлена последняя версия");
     return;
    }
    activity.getSharedPreferences("ryadom", Activity.MODE_PRIVATE).edit().putLong("update_last_check", System.currentTimeMillis()).apply();
    activity.runOnUiThread(() -> prompt(activity, versionName, versionCode, file, url, sha256, size));
   } catch (Exception e) {
    if (manual) {
     activity.toast("Не удалось проверить обновления. Проверьте интернет.");
     activity.setUpdateStatus("Не удалось проверить обновления");
    }
   } finally {
    checking = false;
   }
  });
 }

 private static String fetch(String address) throws Exception {
  HttpURLConnection connection = (HttpURLConnection) new URL(address).openConnection();
  connection.setConnectTimeout(12000);
  connection.setReadTimeout(15000);
  connection.setUseCaches(false);
  connection.setRequestProperty("User-Agent", "BesideBox-Android/" + ChatHost.VERSION);
  connection.setRequestProperty("Cache-Control", "no-cache");
  try {
   if (connection.getResponseCode() != 200) throw new Exception("HTTP " + connection.getResponseCode());
   try (InputStream in = connection.getInputStream()) {
    byte[] data = new byte[65536];
    int count;
    java.io.ByteArrayOutputStream out = new java.io.ByteArrayOutputStream();
    while ((count = in.read(data)) != -1) {
     out.write(data, 0, count);
     if (out.size() > 262144) throw new Exception("Слишком большой манифест");
    }
    return out.toString("UTF-8");
   }
  } finally {
   connection.disconnect();
  }
 }

 private static void prompt(final MainActivity activity, String versionName, int versionCode, String file, String url, String sha256, long size) {
  new AlertDialog.Builder(activity)
   .setTitle("Доступно обновление")
   .setMessage("Установлена " + ChatHost.VERSION + "\nДоступна " + versionName + ".\n\nСкачать и установить?")
   .setNegativeButton("Позже", null)
   .setPositiveButton("Скачать", (dialog, which) -> download(activity, versionName, versionCode, file, url, sha256, size))
   .show();
 }

 private static void download(final MainActivity activity, String versionName, int versionCode, String file, String url, String sha256, long expectedSize) {
  final ProgressDialog progress = new ProgressDialog(activity);
  progress.setTitle("Обновление BesideBox");
  progress.setMessage("Скачиваем " + versionName + "…");
  progress.setProgressStyle(ProgressDialog.STYLE_HORIZONTAL);
  progress.setMax(100);
  progress.setCancelable(true);
  final boolean[] canceled = {false};
  progress.setOnCancelListener(dialog -> canceled[0] = true);
  progress.show();
  activity.io.execute(() -> {
   File dir = new File(activity.getCacheDir(), "updates");
   if (!dir.exists() && !dir.mkdirs()) {
    activity.runOnUiThread(() -> fail(activity, progress, "Не удалось создать папку обновления"));
    return;
   }
   File target = new File(dir, "update-" + versionName.replaceAll("[^0-9A-Za-z._-]", "_") + ".apk");
   File part = new File(dir, target.getName() + ".part");
   HttpURLConnection connection = null;
   try {
    connection = (HttpURLConnection) new URL(url).openConnection();
    connection.setConnectTimeout(15000);
    connection.setReadTimeout(60000);
    connection.setInstanceFollowRedirects(true);
    connection.setUseCaches(false);
    connection.setRequestProperty("User-Agent", "BesideBox-Android/" + ChatHost.VERSION);
    if (connection.getResponseCode() != 200) throw new Exception("HTTP " + connection.getResponseCode());
    long total = connection.getContentLengthLong();
    if (expectedSize > 0 && total > 0 && total != expectedSize) throw new Exception("Размер обновления не совпадает");
    MessageDigest digest = MessageDigest.getInstance("SHA-256");
    long received = 0;
    try (InputStream in = new BufferedInputStream(connection.getInputStream()); FileOutputStream out = new FileOutputStream(part)) {
     byte[] buffer = new byte[65536];
     int count;
     while ((count = in.read(buffer)) != -1) {
      if (canceled[0]) throw new InterruptedException("cancelled");
      out.write(buffer, 0, count);
      digest.update(buffer, 0, count);
      received += count;
      if (total > 0) {
       final int percent = (int) Math.min(99, received * 100 / total);
       activity.runOnUiThread(() -> progress.setProgress(percent));
      }
     }
     out.getFD().sync();
    }
    if (expectedSize > 0 && received != expectedSize) throw new Exception("Размер обновления не совпадает");
    String actual = hex(digest.digest());
    if (!actual.equals(sha256)) throw new Exception("Контрольная сумма обновления не совпала");
    if (!sameSigner(activity, part.getAbsolutePath())) throw new Exception("Подпись обновления не совпадает");
    PackageInfo archive = packageInfo(activity, part.getAbsolutePath());
    if (archive == null || versionCodeOf(archive) < versionCode) throw new Exception("Версия обновления не совпадает");
    if (target.exists()) target.delete();
    if (!part.renameTo(target)) throw new Exception("Не удалось сохранить обновление");
    activity.runOnUiThread(() -> {
     progress.dismiss();
     activity.setUpdateStatus("Обновление скачано");
     install(activity, target);
    });
   } catch (InterruptedException e) {
    if (part.exists()) part.delete();
    activity.runOnUiThread(() -> {
     progress.dismiss();
     activity.setUpdateStatus("Загрузка отменена");
    });
   } catch (Exception e) {
    if (part.exists()) part.delete();
    activity.runOnUiThread(() -> fail(activity, progress, e.getMessage() == null ? "Не удалось скачать обновление" : e.getMessage()));
   } finally {
    if (connection != null) connection.disconnect();
   }
  });
 }

 private static void fail(MainActivity activity, ProgressDialog progress, String message) {
  progress.dismiss();
  activity.setUpdateStatus(message);
  new AlertDialog.Builder(activity)
   .setTitle("Обновление не установлено")
   .setMessage(message)
   .setPositiveButton("Понятно", null)
   .show();
 }

 private static void install(MainActivity activity, File apk) {
  PackageManager pm = activity.getPackageManager();
  if (Build.VERSION.SDK_INT >= 26 && !pm.canRequestPackageInstalls()) {
   pendingApk = apk.getAbsolutePath();
   new AlertDialog.Builder(activity)
    .setTitle("Разрешите установку")
    .setMessage("Android требует разрешить BesideBox установку обновлений. Откройте настройки, включите разрешение и вернитесь в приложение.")
    .setNegativeButton("Позже", null)
    .setPositiveButton("Открыть настройки", (dialog, which) -> {
     try {
      Intent settings = new Intent(Settings.ACTION_MANAGE_UNKNOWN_APP_SOURCES, Uri.parse("package:" + activity.getPackageName()));
      activity.startActivity(settings);
     } catch (Exception e) {
      activity.toast("Откройте настройки Android → Приложения → BesideBox → Установка неизвестных приложений");
     }
    })
    .show();
   return;
  }
  pendingApk = null;
  Uri uri = Uri.parse("content://" + UpdateFileProvider.AUTHORITY + "/" + Uri.encode(apk.getName()));
  Intent intent = new Intent(Intent.ACTION_VIEW)
   .setDataAndType(uri, "application/vnd.android.package-archive")
   .addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION | Intent.FLAG_ACTIVITY_NEW_TASK);
  try {
   activity.startActivity(intent);
  } catch (Exception e) {
   activity.toast("Не удалось открыть установщик Android: " + e.getMessage());
  }
 }

 static void onResume(MainActivity activity) {
  if (pendingApk == null) return;
  PackageManager pm = activity.getPackageManager();
  if (Build.VERSION.SDK_INT >= 26 && !pm.canRequestPackageInstalls()) return;
  File apk = new File(pendingApk);
  if (!apk.isFile()) {
   pendingApk = null;
   return;
  }
  install(activity, apk);
 }

 private static int currentVersionCode(MainActivity activity) {
  try {
   return versionCodeOf(activity.getPackageManager().getPackageInfo(activity.getPackageName(), 0));
  } catch (Exception e) {
   return 0;
  }
 }

 private static int versionCodeOf(PackageInfo info) {
  if (info == null) return 0;
  if (Build.VERSION.SDK_INT >= 28) return (int) info.getLongVersionCode();
  return info.versionCode;
 }

 private static PackageInfo packageInfo(MainActivity activity, String path) {
  int flags = Build.VERSION.SDK_INT >= 28 ? PackageManager.GET_SIGNING_CERTIFICATES : PackageManager.GET_SIGNATURES;
  return activity.getPackageManager().getPackageArchiveInfo(path, flags);
 }

 private static boolean sameSigner(MainActivity activity, String path) {
  try {
   PackageManager pm = activity.getPackageManager();
   int flags = Build.VERSION.SDK_INT >= 28 ? PackageManager.GET_SIGNING_CERTIFICATES : PackageManager.GET_SIGNATURES;
   PackageInfo current = pm.getPackageInfo(activity.getPackageName(), flags);
   PackageInfo archive = pm.getPackageArchiveInfo(path, flags);
   Set<String> a = signerHashes(current), b = signerHashes(archive);
   return !a.isEmpty() && a.equals(b);
  } catch (Exception e) {
   return false;
  }
 }

 private static Set<String> signerHashes(PackageInfo info) {
  Set<String> result = new HashSet<>();
  if (info == null) return result;
  Signature[] signatures = null;
  if (Build.VERSION.SDK_INT >= 28 && info.signingInfo != null) {
   signatures = info.signingInfo.getApkContentsSigners();
  } else {
   signatures = info.signatures;
  }
  if (signatures == null) return result;
  try {
   MessageDigest digest = MessageDigest.getInstance("SHA-256");
   for (Signature signature : signatures) result.add(hex(digest.digest(signature.toByteArray())));
  } catch (Exception ignored) {}
  return result;
 }

 private static String hex(byte[] bytes) {
  StringBuilder out = new StringBuilder(bytes.length * 2);
  for (byte b : bytes) out.append(String.format(Locale.ROOT, "%02x", b));
  return out.toString();
 }
}
