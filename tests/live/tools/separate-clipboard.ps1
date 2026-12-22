param([string]$Exe, [string]$Script)
Add-Type -TypeDefinition @'
using System; using System.Runtime.InteropServices; using System.Text;
public static class S {
  [DllImport("user32", SetLastError=true, CharSet=CharSet.Unicode)] public static extern IntPtr CreateWindowStation(string n, uint f, uint a, IntPtr s);
  [DllImport("user32", SetLastError=true)] public static extern bool SetProcessWindowStation(IntPtr h);
  [DllImport("user32", SetLastError=true, CharSet=CharSet.Unicode)] public static extern IntPtr CreateDesktop(string n, IntPtr d, IntPtr m, uint f, uint a, IntPtr s);
  [DllImport("user32", SetLastError=true)] public static extern bool SetThreadDesktop(IntPtr h);
  [DllImport("user32", SetLastError=true)] public static extern bool OpenClipboard(IntPtr h);
  [DllImport("user32")] public static extern bool EmptyClipboard(); [DllImport("user32")] public static extern bool CloseClipboard();
  [DllImport("user32", SetLastError=true)] public static extern IntPtr SetClipboardData(uint f, IntPtr h);
  [DllImport("user32", CharSet=CharSet.Unicode)] public static extern uint RegisterClipboardFormat(string n);
  [DllImport("user32")] public static extern int CountClipboardFormats();
  [DllImport("kernel32")] static extern IntPtr GlobalAlloc(uint f, UIntPtr n); [DllImport("kernel32")] static extern IntPtr GlobalLock(IntPtr h); [DllImport("kernel32")] static extern bool GlobalUnlock(IntPtr h);
  [DllImport("user32", SetLastError=true, CharSet=CharSet.Unicode)] static extern bool GetUserObjectInformation(IntPtr h, int i, StringBuilder b, int n, out int need);
  [StructLayout(LayoutKind.Sequential, CharSet=CharSet.Unicode)] struct SI { public int cb; public string r1; public string desk; public string title; public int x,y,xs,ys,xc,yc,fa,fl; public short sw, r2; public IntPtr r3,i,o,e; }
  [StructLayout(LayoutKind.Sequential)] struct PI { public IntPtr p, t; public int pid, tid; }
  [DllImport("kernel32", SetLastError=true, CharSet=CharSet.Unicode)] static extern bool CreateProcess(string a, StringBuilder c, IntPtr x, IntPtr y, bool inh, uint f, IntPtr env, string dir, ref SI si, out PI pi);
  [DllImport("kernel32")] static extern uint WaitForSingleObject(IntPtr h, uint ms); [DllImport("kernel32")] static extern bool TerminateProcess(IntPtr h, uint c);
  static string name;
  public static string Run(string cmd) { var si = new SI(); si.cb = Marshal.SizeOf(si); si.desk = name + "\\default"; PI pi; if (!CreateProcess(null, new StringBuilder(cmd), IntPtr.Zero, IntPtr.Zero, false, 0, IntPtr.Zero, null, ref si, out pi)) return "start " + Marshal.GetLastWin32Error(); if (WaitForSingleObject(pi.p, 15000) != 0) { TerminateProcess(pi.p, 1); return "timed out"; } return "ran"; }
  static IntPtr Mem(byte[] b) { var h = GlobalAlloc(2, (UIntPtr)b.Length); var p = GlobalLock(h); Marshal.Copy(b, 0, p, b.Length); GlobalUnlock(h); return h; }
  public static string Enter() { var w = CreateWindowStation(null, 0, 0x37F, IntPtr.Zero); if (w == IntPtr.Zero) return "station " + Marshal.GetLastWin32Error(); if (!SetProcessWindowStation(w)) return "set " + Marshal.GetLastWin32Error(); int need; var sb = new StringBuilder(260); GetUserObjectInformation(w, 2, sb, 520, out need); name = sb.ToString(); var d = CreateDesktop("default", IntPtr.Zero, IntPtr.Zero, 0, 0x1FF, IntPtr.Zero); if (d == IntPtr.Zero) return "desktop " + Marshal.GetLastWin32Error(); return "ok"; }
  public static bool Put(string text, string format, int value) { if (!OpenClipboard(IntPtr.Zero)) return false; EmptyClipboard(); SetClipboardData(13, Mem(Encoding.Unicode.GetBytes(text + "\0"))); if (format != "") SetClipboardData(RegisterClipboardFormat(format), Mem(BitConverter.GetBytes(value))); return CloseClipboard(); }
}
'@
$r = [S]::Enter(); "station: $r"
if ($r -ne 'ok') { exit 1 }
"formats in the new clipboard before anything: $([S]::CountClipboardFormats())"
foreach ($c in @(@('plain words','',0), @('hunter2-excluded','ExcludeClipboardContentFromMonitorProcessing',0), @('hunter2-noinclude','CanIncludeInClipboardHistory',0), @('included','CanIncludeInClipboardHistory',1), @('viewer ignore','Clipboard Viewer Ignore',0))) {
  [void][S]::Put($c[0], $c[1], $c[2])
  $env:CLIP_OUT = [IO.Path]::GetTempFileName()
  $how = [S]::Run("`"$Exe`" `"$Script`" --disable-gpu --no-sandbox")
  "$($c[0]) => $how $(Get-Content -Raw -Encoding UTF8 $env:CLIP_OUT)"; Remove-Item $env:CLIP_OUT
}
