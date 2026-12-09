using System;
using System.Drawing;
using System.IO;
using System.Reflection;
using System.Runtime.InteropServices;
using System.Threading.Tasks;
using System.Windows.Forms;
using Microsoft.Web.WebView2.Core;
using Microsoft.Web.WebView2.WinForms;

namespace Ryadom {
 // WebView2 is shipped as embedded managed assemblies plus WebView2Loader.dll extracted to a stable
 // per-user folder, so Ryadom-Windows.exe remains a single portable file.
 internal static class WebView2Bootstrap {
  private static bool prepared;
  public static void InstallResolver() {
   AppDomain.CurrentDomain.AssemblyResolve += (sender, args) => {
    string name = new AssemblyName(args.Name).Name;
    string resource = name == "Microsoft.Web.WebView2.Core" ? "WebView2.Core.dll" : name == "Microsoft.Web.WebView2.WinForms" ? "WebView2.WinForms.dll" : null;
    if (resource == null) return null;
    using (Stream input = Assembly.GetExecutingAssembly().GetManifestResourceStream(resource)) {
     if (input == null) return null;
     byte[] bytes = new byte[input.Length]; int offset = 0;
     while (offset < bytes.Length) { int read = input.Read(bytes, offset, bytes.Length - offset); if (read <= 0) break; offset += read; }
     return Assembly.Load(bytes);
    }
   };
  }
  public static void Prepare() {
   if (prepared) return;
   string folder = Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData), "Ryadom", "webview2");
   Directory.CreateDirectory(folder);
   string loader = Path.Combine(folder, "WebView2Loader.dll");
   if (!File.Exists(loader)) {
    using (Stream input = Assembly.GetExecutingAssembly().GetManifestResourceStream("WebView2Loader.dll")) {
     if (input == null) throw new InvalidOperationException("В сборке нет WebView2Loader.dll");
     string temporary = loader + ".tmp";
     using (FileStream output = File.Create(temporary)) input.CopyTo(output);
     File.Move(temporary, loader);
    }
   }
   CoreWebView2Environment.SetLoaderDllFolderPath(folder);
   prepared = true;
  }
 }
 internal sealed class ChatWindow : Form {
  private WebView2 view;
  private readonly Label version = new Label();
  private readonly string downloads = Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.UserProfile), "Downloads", "BesideBox");
  private readonly Action<Exception> failure;
  private readonly Action checkUpdates;
  private readonly string deviceId, deviceToken;
  private string pendingUrl;
  private bool allowClose, failed;
  private volatile bool scriptsReady;
  [DllImport("user32.dll")]
  private static extern bool ShowWindowAsync(IntPtr hWnd, int nCmdShow);
  [DllImport("user32.dll")]
  private static extern bool SetForegroundWindow(IntPtr hWnd);
  private const int SW_RESTORE = 9;
  private const int SW_SHOW = 5;
  public ChatWindow(string url) : this(url, null, "", "", null) { }
  public ChatWindow(string url, Action<Exception> onFailure) : this(url, onFailure, "", "", null) { }
  public ChatWindow(string url, Action<Exception> onFailure, string deviceId, string deviceToken) : this(url, onFailure, deviceId, deviceToken, null) { }
  public ChatWindow(string url, Action<Exception> onFailure, string deviceId, string deviceToken, Action checkUpdates) {
   failure = onFailure;
   this.checkUpdates = checkUpdates;
   this.deviceId = deviceId ?? "";
   this.deviceToken = deviceToken ?? "";
   WebView2Bootstrap.Prepare();
   try { if (string.IsNullOrEmpty(CoreWebView2Environment.GetAvailableBrowserVersionString())) throw new InvalidOperationException("WebView2 Runtime не установлен"); }
   catch (Exception e) { throw new InvalidOperationException("Для окна BesideBox нужен Microsoft Edge WebView2 Runtime. Установите его и повторите запуск.", e); }
   view = new WebView2();
   string profile = Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData), "Ryadom", "webview2-data");
   Directory.CreateDirectory(profile);
   view.CreationProperties = new CoreWebView2CreationProperties { UserDataFolder = profile };
   pendingUrl = url;
   Text = "BesideBox";
   Icon = Icon.ExtractAssociatedIcon(Application.ExecutablePath);
   HandleCreated += (s, e) => WindowChrome.Apply(this, false);
   BackColor = Color.FromArgb(245, 246, 243);
   ClientSize = new Size(1180, 820);
   MinimumSize = new Size(720, 520);
   Panel toolbar = new Panel { Dock = DockStyle.Top, Height = 42, BackColor = Color.FromArgb(241, 243, 239) };
   version.AutoSize = true; version.Text = "BesideBox " + VersionText();
   version.Location = new Point(14, 13); version.ForeColor = Color.FromArgb(90, 110, 94);
   toolbar.Controls.Add(version);
   view.Dock = DockStyle.Fill;
   Controls.Add(view); Controls.Add(toolbar);
   Directory.CreateDirectory(downloads);
   Load += (s, e) => Initialize();
   FormClosing += (s, e) => { if (!allowClose) { e.Cancel = true; Hide(); } };
  }
  public void Navigate(string url) {
   pendingUrl = url;
   if (scriptsReady && view.CoreWebView2 != null) view.CoreWebView2.Navigate(url);
   ShowAndActivate();
  }
  public void ShowAndActivate() {
   Show();
   if (WindowState == FormWindowState.Minimized) {
    WindowState = FormWindowState.Normal;
    try { ShowWindowAsync(Handle, SW_RESTORE); } catch { }
   } else {
    try { ShowWindowAsync(Handle, SW_SHOW); } catch { }
   }
   BringToFront();
   Activate();
   try { SetForegroundWindow(Handle); } catch { }
  }
  public void CloseForExit() { allowClose = true; Close(); }
  private void Initialize() {
   view.CoreWebView2InitializationCompleted += (s, e) => {
    if (!e.IsSuccess) { Fail(e.InitializationException); return; }
    CoreWebView2 core = view.CoreWebView2;
    core.Settings.AreDefaultContextMenusEnabled = false;
    core.Settings.IsStatusBarEnabled = false;
    core.Settings.AreDevToolsEnabled = false;
    core.Settings.IsZoomControlEnabled = true;
    core.WebMessageReceived += (a, b) => {
     string message = b.TryGetWebMessageAsString();
     if (message == "openDownloads") { OpenDownloads(); return; }
     if (message == "checkUpdates") { if (checkUpdates != null) { try { BeginInvoke(checkUpdates); } catch { } } return; }
     if (message == "chooseRole") { try { File.WriteAllText(Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData), "Ryadom", "choose-role"), "choose"); } catch { } return; }
     if (message != null && message.StartsWith("deviceName:", StringComparison.Ordinal)) { try { string path = Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData), "Ryadom", "device-name"); string value = message.Substring(11).Trim(); if (value.Length > 40) value = value.Substring(0, 40); if (value.Length > 0) File.WriteAllText(path, value, new System.Text.UTF8Encoding(false)); } catch { } return; }
     if (message != null && message.StartsWith("theme:", StringComparison.Ordinal)) {
      bool dark = message.Substring(6) == "dark";
      try { BeginInvoke(new Action(() => WindowChrome.Apply(this, dark))); } catch { }
      return;
     }
     if (message != null && message.StartsWith("roster:", StringComparison.Ordinal)) {
      try { File.WriteAllText(Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData), "Ryadom", "trust-roster.json"), message.Substring(7), new System.Text.UTF8Encoding(false)); } catch {}
     }
    };
    core.DownloadStarting += (a, b) => {
     string name = Path.GetFileName(b.ResultFilePath);
     if (string.IsNullOrEmpty(name)) name = "file";
     name = name.Replace('/', '_').Replace('\\', '_');
     if (name.Length > 120) name = name.Substring(name.Length - 120);
     string path;
     do { path = Path.Combine(downloads, DateTime.Now.ToString("yyyyMMdd-HHmmss-fff") + "-" + Guid.NewGuid().ToString("N").Substring(0, 8) + "-" + name); } while (File.Exists(path) || File.Exists(path + ".crdownload"));
     b.ResultFilePath = path; b.Handled = true; lastDownload = path;
    };
    core.AddScriptToExecuteOnDocumentCreatedAsync("window.ryadom={chooseRole:function(){window.chrome.webview.postMessage('chooseRole');},saveDeviceName:function(value){window.chrome.webview.postMessage('deviceName:'+value);},deviceName:'" + DeviceName().Replace("'","\\'") + "',appVersion:'" + VersionText().Replace("'", "\\'") + "',deviceId:'" + deviceId.Replace("'", "\\'") + "',deviceToken:'" + deviceToken.Replace("'", "\\'") + "',saveRoster:function(value){window.chrome.webview.postMessage('roster:'+value);},openDownloads:function(){window.chrome.webview.postMessage('openDownloads');},checkUpdates:function(){window.chrome.webview.postMessage('checkUpdates');},setTheme:function(value){window.chrome.webview.postMessage('theme:'+value);}};").ContinueWith(task => {
     if (task.IsFaulted) { Fail(task.Exception); return; }
     scriptsReady = true;
     if (string.IsNullOrEmpty(pendingUrl)) return;
     try { BeginInvoke(new Action(() => { if (view.CoreWebView2 != null) view.CoreWebView2.Navigate(pendingUrl); })); } catch { }
    });
   };
   try { view.EnsureCoreWebView2Async(null); }
   catch (Exception e) { Fail(e); }
  }
  private void Fail(Exception e) {
   if (InvokeRequired) { try { BeginInvoke(new Action(() => Fail(e))); } catch { } return; }
   if (failed) return; failed = true;
   try { Hide(); } catch { }
   if (failure != null) { try { failure(e); } catch { } }
   else MessageBox.Show("Не удалось запустить WebView2: " + e.Message, "BesideBox", MessageBoxButtons.OK, MessageBoxIcon.Warning);
  }
  private static string DeviceName() {
   try {
    string path = Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData), "Ryadom", "device-name");
    return File.Exists(path) ? File.ReadAllText(path).Trim() : "";
   } catch { return ""; }
  }  private static string VersionText() {
   Version value = Assembly.GetExecutingAssembly().GetName().Version;
   return value.Major + "." + value.Minor + "." + value.Build;
  }
  private string lastDownload;
  private void OpenDownloads() {
   Directory.CreateDirectory(downloads);
   try {
    if (!string.IsNullOrEmpty(lastDownload) && File.Exists(lastDownload)) System.Diagnostics.Process.Start("explorer.exe", "/select,\"" + lastDownload + "\"");
    else System.Diagnostics.Process.Start("explorer.exe", "\"" + downloads + "\"");
   } catch (Exception e) { MessageBox.Show("Не удалось открыть папку загрузок: " + e.Message, "BesideBox", MessageBoxButtons.OK, MessageBoxIcon.Warning); }
  }
 }
}
