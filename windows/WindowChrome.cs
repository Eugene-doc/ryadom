using System;
using System.Runtime.InteropServices;
using System.Windows.Forms;

namespace Ryadom {
 // Windows 10/11 caption polish. Keeps the native frame: no custom hit-testing,
 // so snap, resize, multi-monitor and accessibility continue to work.
 internal static class WindowChrome {
  private const int DwmUseImmersiveDarkMode = 20;
  private const int DwmWindowCornerPreference = 33;
  private const int DwmCaptionColor = 35;
  private const int DwmTextColor = 36;
  private const int DwmwcpRound = 2;

  [DllImport("dwmapi.dll")]
  private static extern int DwmSetWindowAttribute(IntPtr hwnd, int attribute, ref int value, int size);
  [DllImport("dwmapi.dll")]
  private static extern int DwmSetWindowAttribute(IntPtr hwnd, int attribute, ref uint value, int size);

  public static void Apply(Form form, bool dark) {
   if (form == null || !form.IsHandleCreated) return;
   try {
    int immersive = dark ? 1 : 0;
    DwmSetWindowAttribute(form.Handle, DwmUseImmersiveDarkMode, ref immersive, sizeof(int));
    int corner = DwmwcpRound;
    DwmSetWindowAttribute(form.Handle, DwmWindowCornerPreference, ref corner, sizeof(int));
    // COLORREF is 0x00BBGGRR. Values mirror the web tokens.
    uint caption = dark ? 0x00191B17u : 0x00F2F5F4u;
    DwmSetWindowAttribute(form.Handle, DwmCaptionColor, ref caption, sizeof(uint));
    uint text = dark ? 0x00EFF4EFu : 0x00111614u;
    DwmSetWindowAttribute(form.Handle, DwmTextColor, ref text, sizeof(uint));
   } catch { }
  }
 }
}
