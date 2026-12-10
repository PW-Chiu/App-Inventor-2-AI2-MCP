// What is known about common Android emulators for Windows: their programs, the adb they bring along
// and the local ports on which their devices answer.
import { execFile } from 'node:child_process';
import path from 'node:path';

export interface Running { name: string; path: string; id: number }
/** The emulators and adb programs that are running, and the local ports in use. */
export interface Survey { programs: Running[]; ports: number[] }
export interface Host { survey(): Promise<Survey>; raise(processes: number[]): Promise<void> }

interface Emulator { name: string; program: RegExp; adb: string[]; hasPort: (port: number) => boolean; /** adb finds it without help. */ automatic?: true }
const every = (first: number, step: number, count: number) => (port: number) => port >= first && (port - first) % step === 0 && port < first + step * count;
const standard = every(5555, 2, 16);

export const EMULATORS: Emulator[] = [
  { name: 'LDPlayer', program: /^dnplayer$/i, adb: ['adb.exe'], hasPort: (p) => p >= 5555 && p % 2 === 1 && p < 5755, automatic: true },
  { name: 'NoxPlayer', program: /^nox$/i, adb: ['nox_adb.exe'], hasPort: (p) => p === 62001 || (p >= 62025 && p < 62100) || (p >= 59865 && p < 59900) },
  { name: 'BlueStacks', program: /^hd-player$/i, adb: ['HD-Adb.exe'], hasPort: every(5555, 10, 40) },
  { name: 'MuMu Player', program: /^(MuMuPlayer|MuMuNxDevice|NemuPlayer)$/i, adb: ['adb.exe', '../../../nx_main/adb.exe', '../vmonitor/bin/adb_server.exe'], hasPort: (p) => p === 7555 || every(16384, 32, 64)(p) },
  { name: 'MEmu', program: /^memu$/i, adb: ['adb.exe'], hasPort: every(21503, 10, 60) },
  { name: 'Android Studio emulator', program: /^qemu-system-/i, adb: ['../../../platform-tools/adb.exe'], hasPort: standard, automatic: true },
];

const PROGRAMS = '^(dnplayer|nox|hd-player|MuMuPlayer|MuMuNxDevice|NemuPlayer|memu|qemu-system-.*|adb|nox_adb|hd-adb|adb_server)$';
const portOf = (device: string) => Number(/\d+$/.exec(device)?.[0]) + (device.startsWith('emulator-') ? 1 : 0);
const kindOf = (p: Running) => EMULATORS.find((e) => e.program.test(p.name));

/** Addresses of running emulators that adb does not look for by itself. */
export function addresses({ programs, ports }: Survey): string[] {
  const kinds = new Set(programs.map(kindOf).filter((k) => k && !k.automatic));
  return [...new Set(ports)].filter((p) => [...kinds].some((k) => k!.hasPort(p))).map((p) => `127.0.0.1:${p}`);
}

/** The running emulators that a device may belong to. Normally there is one. */
export function ownersOf(device: string, { programs }: Survey): (Running & { emulator: string })[] {
  return programs.flatMap((p) => { const k = kindOf(p); return k?.hasPort(portOf(device)) ? [{ ...p, emulator: k.name }] : []; });
}

/** adb programs that fit what is running, best first. Different versions of adb stop each other's server. */
export function adbPrograms({ programs }: Survey): string[] {
  return [
    ...programs.filter((p) => p.path && /^(adb|nox_adb|hd-adb|adb_server)$/i.test(p.name)).map((p) => p.path),
    ...programs.flatMap((p) => p.path ? (kindOf(p)?.adb ?? []).map((a) => path.resolve(path.dirname(p.path), a)) : []),
  ];
}

function powershell(script: string): Promise<string> {
  return new Promise((resolve, reject) => {
    const child = execFile('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', '-'], { timeout: 15_000, windowsHide: true }, (error, stdout) => error ? reject(error) : resolve(stdout));
    child.stdin!.on('error', () => undefined); // The program ended early; the callback reports why.
    child.stdin!.end(`${script}\n`);
  });
}

export const windowsHost: Host = {
  async survey() {
    if (process.platform !== 'win32') return { programs: [], ports: [] };
    try {
      return JSON.parse(await powershell([
        '[Console]::OutputEncoding = [Text.Encoding]::UTF8',
        `$p = @(Get-Process | Where-Object { $_.ProcessName -match '${PROGRAMS}' } | ForEach-Object { @{ name = $_.ProcessName; path = [string]$_.Path; id = $_.Id } })`,
        '$t = @([Net.NetworkInformation.IPGlobalProperties]::GetIPGlobalProperties().GetActiveTcpListeners() | ForEach-Object { $_.Port })',
        'ConvertTo-Json -Compress -Depth 3 @{ programs = $p; ports = $t }',
      ].join('\n')));
    } catch (e) {
      console.error(`Running emulators could not be listed: ${(e as Error).message}`);
      return { programs: [], ports: [] };
    }
  },

  /** Shows the main windows of programs in front of all others, also if minimized, and switches to them. They are not pinned there. */
  async raise(processes) {
    const ids = processes.filter((p) => Number.isSafeInteger(p) && p > 0);
    if (process.platform !== 'win32' || !ids.length) return;
    await powershell(`Add-Type -TypeDefinition '${RAISE.replace(/\s*\n\s*/g, ' ')}'\n${ids.map((id) => `[AppInventorMcp]::Raise(${id})`).join('\n')}`);
  },
};

// The main window is the largest one: emulators also have invisible windows of size zero. Making it topmost
// for a moment raises it. It must also become the active window: otherwise the window the user was in stays
// active, and clicking that one does not bring it back to the front. Windows that always are topmost stay that way.
const RAISE = `
  using System;
  using System.Runtime.InteropServices;
  public static class AppInventorMcp {
    delegate bool Visit(IntPtr window, IntPtr data);
    struct Rect { public int Left, Top, Right, Bottom; }
    [DllImport("user32.dll")] static extern bool EnumWindows(Visit visit, IntPtr data);
    [DllImport("user32.dll")] static extern int GetWindowThreadProcessId(IntPtr window, out int process);
    [DllImport("user32.dll")] static extern bool IsWindowVisible(IntPtr window);
    [DllImport("user32.dll")] static extern bool IsIconic(IntPtr window);
    [DllImport("user32.dll")] static extern IntPtr GetWindow(IntPtr window, uint relation);
    [DllImport("user32.dll")] static extern bool GetWindowRect(IntPtr window, out Rect rect);
    [DllImport("user32.dll")] static extern int GetWindowLong(IntPtr window, int index);
    [DllImport("user32.dll")] static extern bool ShowWindow(IntPtr window, int command);
    [DllImport("user32.dll")] static extern bool SetWindowPos(IntPtr window, IntPtr after, int x, int y, int width, int height, uint flags);
    [DllImport("user32.dll")] static extern IntPtr GetForegroundWindow();
    [DllImport("user32.dll")] static extern bool SetForegroundWindow(IntPtr window);
    [DllImport("user32.dll")] static extern bool AttachThreadInput(int thread, int to, bool attach);
    [DllImport("kernel32.dll")] static extern int GetCurrentThreadId();
    static void Activate(IntPtr window) {
      int process, me = GetCurrentThreadId();
      int other = GetWindowThreadProcessId(GetForegroundWindow(), out process);
      bool attached = other != 0 && other != me && AttachThreadInput(me, other, true);
      try { SetForegroundWindow(window); } finally { if (attached) AttachThreadInput(me, other, false); }
    }
    public static void Raise(int wanted) {
      IntPtr best = IntPtr.Zero; long size = 0;
      EnumWindows((w, d) => {
        int process; Rect r;
        GetWindowThreadProcessId(w, out process);
        if (process != wanted || !IsWindowVisible(w) || GetWindow(w, 4) != IntPtr.Zero || !GetWindowRect(w, out r)) return true;
        long area = IsIconic(w) ? long.MaxValue : (long)(r.Right - r.Left) * (r.Bottom - r.Top);
        if (area > size) { size = area; best = w; }
        return true;
      }, IntPtr.Zero);
      if (best == IntPtr.Zero) return;
      if (IsIconic(best)) ShowWindow(best, 4);
      if ((GetWindowLong(best, -20) & 8) != 0) return;
      SetWindowPos(best, new IntPtr(-1), 0, 0, 0, 0, 0x13);
      SetWindowPos(best, new IntPtr(-2), 0, 0, 0, 0, 0x13);
      Activate(best);
    }
  }`;
