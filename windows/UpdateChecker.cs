using System;
using System.Diagnostics;
using System.IO;
using System.Net;
using System.Reflection;
using System.Security.Cryptography;
using System.Security.Cryptography.X509Certificates;
using System.Text.RegularExpressions;
using System.Threading;
using System.Windows.Forms;
using Microsoft.Win32;

namespace Ryadom {
 internal sealed class UpdateInfo {
  public Version Version;
  public string Url;
  public string Sha256;
 }
 internal static class UpdateChecker {
  internal const string ManifestUrl = "https://github.com/Eugene-doc/ryadom/releases/latest/download/update.json";
  private const string PinnedThumbprint = "AFB91358DBA309C2CABF241821ACB384D8C5F4B5";
  private static readonly string Updates = Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData), "Ryadom", "updates");

  internal static Version CurrentVersion { get { return Assembly.GetExecutingAssembly().GetName().Version; } }

  internal static bool IsInstalled() {
   try { using (var key = Registry.CurrentUser.OpenSubKey(@"Software\Microsoft\Windows\CurrentVersion\Uninstall\Ryadom")) return key != null; } catch { return false; }
  }

  internal static bool TryFind(out UpdateInfo info) {
   info = null;
   for (int attempt = 0; attempt < 3; attempt++) {
    try {
     ServicePointManager.SecurityProtocol = (SecurityProtocolType)3072;
     var request = (HttpWebRequest)WebRequest.Create(ManifestUrl + "?t=" + DateTime.UtcNow.Ticks);
     request.UserAgent = "Ryadom/" + CurrentVersion;
     request.Timeout = 8000; request.ReadWriteTimeout = 8000; request.Proxy = null;
     request.CachePolicy = new System.Net.Cache.RequestCachePolicy(System.Net.Cache.RequestCacheLevel.NoCacheNoStore);
     string json;
     using (var response = request.GetResponse()) using (var reader = new StreamReader(response.GetResponseStream())) json = reader.ReadToEnd();
     var versionMatch = Regex.Match(json, "\"version\"\\s*:\\s*\"([^\"]+)\"");
     var urlMatch = Regex.Match(json, "\"url\"\\s*:\\s*\"([^\"]+)\"");
     var hashMatch = Regex.Match(json, "\"sha256\"\\s*:\\s*\"([0-9a-fA-F]{64})\"");
     if (!versionMatch.Success || !urlMatch.Success || !hashMatch.Success) return false;
     Version version;
     if (!Version.TryParse(versionMatch.Groups[1].Value, out version) || version <= CurrentVersion) return false;
     var current = new Version(CurrentVersion.Major, CurrentVersion.Minor, CurrentVersion.Build < 0 ? 0 : CurrentVersion.Build);
     var candidate = new Version(version.Major, version.Minor, version.Build < 0 ? 0 : version.Build);
     if (candidate <= current) return false;
     info = new UpdateInfo { Version = version, Url = urlMatch.Groups[1].Value, Sha256 = hashMatch.Groups[1].Value.ToLowerInvariant() };
     return true;
    } catch {
     if (attempt < 2) Thread.Sleep(350 * (attempt + 1));
    }
   }
   return false;
  }
  internal static string Download(UpdateInfo info) {
   Directory.CreateDirectory(Updates);
   string name = Path.GetFileName(new Uri(info.Url).AbsolutePath);
   if (string.IsNullOrEmpty(name) || name.IndexOfAny(Path.GetInvalidFileNameChars()) >= 0) name = "BesideBox-Setup-" + info.Version + ".exe";
   string path = Path.Combine(Updates, name);
   string temp = path + ".part";
   try {
    ServicePointManager.SecurityProtocol = (SecurityProtocolType)3072;
    using (var client = new WebClient()) { client.Headers["User-Agent"] = "Ryadom/" + CurrentVersion; client.DownloadFile(info.Url, temp); }
    string actual;
    using (var sha = SHA256.Create()) using (var stream = File.OpenRead(temp)) actual = BitConverter.ToString(sha.ComputeHash(stream)).Replace("-", "").ToLowerInvariant();
    if (actual != info.Sha256) throw new InvalidDataException("Контрольная сумма обновления не совпала");
    VerifySignature(temp);
    var fileVersion = FileVersionInfo.GetVersionInfo(temp).FileVersion;
    Version parsed;
    if (Version.TryParse(fileVersion, out parsed)) {
     var expected = new Version(info.Version.Major, info.Version.Minor, info.Version.Build < 0 ? 0 : info.Version.Build);
     var actualVersion = new Version(parsed.Major, parsed.Minor, parsed.Build < 0 ? 0 : parsed.Build);
     if (actualVersion < expected) throw new InvalidDataException("Версия установщика не совпадает с манифестом");
    }
    if (File.Exists(path)) File.Delete(path);
    File.Move(temp, path);
    return path;
   } finally { try { if (File.Exists(temp)) File.Delete(temp); } catch { } }
  }

  private static void VerifySignature(string path) {
   X509Certificate certificate;
   try { certificate = X509Certificate.CreateFromSignedFile(path); }
   catch { throw new InvalidDataException("Установщик обновления не подписан"); }
   string thumbprint = certificate.GetCertHashString();
   if (!string.Equals(thumbprint, PinnedThumbprint, StringComparison.OrdinalIgnoreCase)) throw new InvalidDataException("Подпись установщика обновления не совпадает");
  }

  internal static void StartInstaller(string path) {
   var start = new ProcessStartInfo(path, "/SILENT /SUPPRESSMSGBOXES /NORESTART /CLOSEAPPLICATIONS /FORCECLOSEAPPLICATIONS") { UseShellExecute = true, WorkingDirectory = Path.GetDirectoryName(path) };
   Process.Start(start);
  }

  internal static bool Prompt(IWin32Window owner, bool manual) {
   UpdateInfo info;
   if (!TryFind(out info)) { if (manual) MessageBox.Show(owner, "Установлена последняя версия BesideBox.", "Обновления", MessageBoxButtons.OK, MessageBoxIcon.Information); return false; }
   return Prompt(owner, manual, info);
  }

  internal static bool Prompt(IWin32Window owner, bool manual, UpdateInfo info) {
   if (info == null) return Prompt(owner, manual);
   if (!IsInstalled()) {
    if (MessageBox.Show(owner, "Доступна версия " + info.Version + ", но BesideBox запущен в portable-режиме.\n\nОткрыть страницу загрузки установщика?", "Обновление", MessageBoxButtons.YesNo, MessageBoxIcon.Information) == DialogResult.Yes) Process.Start(info.Url);
    return false;
   }
   string message = "Доступна версия " + info.Version + ".\n\nСейчас установлена " + CurrentVersion.ToString(3) + ". Приложение будет закрыто, обновление установится и BesideBox запустится снова.\n\nПродолжить?";
   if (MessageBox.Show(owner, message, "Доступно обновление", MessageBoxButtons.YesNo, MessageBoxIcon.Question) != DialogResult.Yes) return false;
   try {
    Cursor.Current = Cursors.WaitCursor;
    string path = Download(info);
    Cursor.Current = Cursors.Default;
    StartInstaller(path);
    return true;
   } catch (Exception e) {
    Cursor.Current = Cursors.Default;
    MessageBox.Show(owner, "Не удалось установить обновление:\n\n" + e.Message, "Обновление", MessageBoxButtons.OK, MessageBoxIcon.Error);
    return false;
   }
  }
 }
}
