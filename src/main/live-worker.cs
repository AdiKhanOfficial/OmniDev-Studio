// live-worker.cs — Compiled desktop capture/input worker for OmniDev Studio
// DXGI Desktop Duplication (hardware-accelerated) with GDI+ fallback.
// Binary output protocol, base64 JSON input on stdin.
//
// Compile with .NET Framework csc.exe:
//   csc /nologo /optimize+ /platform:x64 /out:live-worker.exe
//       /r:System.Drawing.dll /r:UIAutomationClient.dll
//       /r:UIAutomationTypes.dll /r:WindowsBase.dll live-worker.cs

using System;
using System.Collections.Generic;
using System.Diagnostics;
using System.Drawing;
using System.Drawing.Imaging;
using System.IO;
using System.Runtime.InteropServices;
using System.Text;
using System.Threading;
using System.Windows.Automation;

class LiveWorker
{
    // ==================== Win32 Interop ====================

    [DllImport("user32.dll")] static extern bool SetProcessDPIAware();
    [DllImport("user32.dll")] static extern int GetSystemMetrics(int n);
    [DllImport("user32.dll")] static extern bool SetCursorPos(int x, int y);
    [DllImport("user32.dll")] static extern bool GetCursorPos(out POINT p);
    [DllImport("user32.dll")] static extern IntPtr GetForegroundWindow();
    [DllImport("user32.dll")] static extern short GetAsyncKeyState(int key);
    [DllImport("user32.dll")] static extern uint SendInput(uint n, INPUT[] inputs, int size);
    [DllImport("user32.dll")] static extern bool GetCursorInfo(ref CURSORINFO ci);
    [DllImport("user32.dll")] static extern bool DrawIconEx(IntPtr hdc, int x, int y, IntPtr hIcon,
        int cx, int cy, uint frame, IntPtr brush, uint flags);
    [DllImport("kernel32.dll", EntryPoint = "RtlMoveMemory")]
    static extern void CopyMemory(IntPtr dst, IntPtr src, uint len);

    [StructLayout(LayoutKind.Sequential)]
    struct POINT { public int x, y; }

    [StructLayout(LayoutKind.Sequential)]
    struct CURSORINFO { public int cbSize, flags; public IntPtr hCursor; public POINT ptScreenPos; }

    [StructLayout(LayoutKind.Sequential)]
    struct INPUT
    {
        public uint type, alignment;
        public ushort vk, scan;
        public uint flags, time;
        public uint mouseFlags, mouseTime;
        public IntPtr mouseExtra;
    }

    static readonly int INPUT_SIZE = Marshal.SizeOf(typeof(INPUT));

    // ==================== DXGI / D3D11 Interop ====================

    [DllImport("dxgi.dll")]
    static extern int CreateDXGIFactory1(ref Guid riid, out IntPtr factory);

    [DllImport("d3d11.dll")]
    static extern int D3D11CreateDevice(IntPtr adapter, int driverType, IntPtr software,
        uint flags, int[] levels, int numLevels, int sdkVersion,
        out IntPtr device, out int featureLevel, out IntPtr context);

    static readonly Guid IID_IDXGIFactory1 = new Guid("770aae78-f26f-4dba-a829-253c83d1b387");
    static readonly Guid IID_IDXGIOutput1 = new Guid("00cddea8-939b-4b83-a340-a685226666cc");
    static readonly Guid IID_ID3D11Texture2D = new Guid("6f15aaf2-d208-4e89-9ab4-489535d34f9c");

    [StructLayout(LayoutKind.Sequential)]
    struct DXGI_OUTDUPL_DESC
    {
        public uint Width, Height, RefreshNum, RefreshDen, Format, ScanlineOrdering, Scaling;
        public uint Rotation;
        public int DesktopImageInSystemMemory;
    }

    [StructLayout(LayoutKind.Sequential)]
    struct DXGI_OUTDUPL_FRAME_INFO
    {
        public long LastPresentTime, LastMouseUpdateTime;
        public uint AccumulatedFrames;
        public int RectsCoalesced, ProtectedContentMaskedOut;
        public int PointerX, PointerY, PointerVisible;
        public uint TotalMetadataBufferSize, PointerShapeBufferSize;
    }

    [StructLayout(LayoutKind.Sequential)]
    struct D3D11_TEXTURE2D_DESC
    {
        public uint Width, Height, MipLevels, ArraySize, Format;
        public uint SampleCount, SampleQuality;
        public uint Usage, BindFlags, CPUAccessFlags, MiscFlags;
    }

    [StructLayout(LayoutKind.Sequential)]
    struct D3D11_MAPPED_SUBRESOURCE
    {
        public IntPtr pData;
        public uint RowPitch, DepthPitch;
    }

    // COM vtable delegates
    [UnmanagedFunctionPointer(CallingConvention.StdCall)]
    delegate uint ReleaseDel(IntPtr self);
    [UnmanagedFunctionPointer(CallingConvention.StdCall)]
    delegate int QueryInterfaceDel(IntPtr self, ref Guid iid, out IntPtr obj);
    [UnmanagedFunctionPointer(CallingConvention.StdCall)]
    delegate int EnumAdapters1Del(IntPtr self, uint index, out IntPtr adapter);
    [UnmanagedFunctionPointer(CallingConvention.StdCall)]
    delegate int EnumOutputsDel(IntPtr self, uint index, out IntPtr output);
    [UnmanagedFunctionPointer(CallingConvention.StdCall)]
    delegate int DuplicateOutputDel(IntPtr self, IntPtr device, out IntPtr duplication);
    [UnmanagedFunctionPointer(CallingConvention.StdCall)]
    delegate void GetDuplDescDel(IntPtr self, out DXGI_OUTDUPL_DESC desc);
    [UnmanagedFunctionPointer(CallingConvention.StdCall)]
    delegate int AcquireNextFrameDel(IntPtr self, uint timeout, out DXGI_OUTDUPL_FRAME_INFO info, out IntPtr resource);
    [UnmanagedFunctionPointer(CallingConvention.StdCall)]
    delegate int ReleaseFrameDel(IntPtr self);
    [UnmanagedFunctionPointer(CallingConvention.StdCall)]
    delegate int CreateTexture2DDel(IntPtr self, ref D3D11_TEXTURE2D_DESC desc, IntPtr init, out IntPtr tex);
    [UnmanagedFunctionPointer(CallingConvention.StdCall)]
    delegate void CopyResourceDel(IntPtr self, IntPtr dst, IntPtr src);
    [UnmanagedFunctionPointer(CallingConvention.StdCall)]
    delegate int MapDel(IntPtr self, IntPtr res, uint sub, uint type, uint flags, out D3D11_MAPPED_SUBRESOURCE mapped);
    [UnmanagedFunctionPointer(CallingConvention.StdCall)]
    delegate void UnmapDel(IntPtr self, IntPtr res, uint sub);

    static Delegate VT(IntPtr obj, int slot, Type t)
    {
        IntPtr vtbl = Marshal.ReadIntPtr(obj);
        IntPtr fn = Marshal.ReadIntPtr(vtbl, slot * IntPtr.Size);
        return Marshal.GetDelegateForFunctionPointer(fn, t);
    }

    static void Release(ref IntPtr obj)
    {
        if (obj != IntPtr.Zero)
        {
            ((ReleaseDel)VT(obj, 2, typeof(ReleaseDel)))(obj);
            obj = IntPtr.Zero;
        }
    }

    // ==================== DXGI State ====================

    static IntPtr dxFactory, dxAdapter, dxOutput, dxOutput1;
    static IntPtr dxDevice, dxContext, dxDuplication, dxStaging;
    static int dxWidth, dxHeight;
    static bool dxAvailable;

    static bool InitDxgi()
    {
        try
        {
            Guid iid = IID_IDXGIFactory1;
            if (CreateDXGIFactory1(ref iid, out dxFactory) < 0) return false;

            if (((EnumAdapters1Del)VT(dxFactory, 12, typeof(EnumAdapters1Del)))
                (dxFactory, 0, out dxAdapter) < 0)
            { CleanupDxgi(); return false; }

            if (((EnumOutputsDel)VT(dxAdapter, 7, typeof(EnumOutputsDel)))
                (dxAdapter, 0, out dxOutput) < 0)
            { CleanupDxgi(); return false; }

            Guid iidOut1 = IID_IDXGIOutput1;
            if (((QueryInterfaceDel)VT(dxOutput, 0, typeof(QueryInterfaceDel)))
                (dxOutput, ref iidOut1, out dxOutput1) < 0)
            { CleanupDxgi(); return false; }

            int fl;
            if (D3D11CreateDevice(dxAdapter, 0, IntPtr.Zero, 0, null, 0, 7,
                out dxDevice, out fl, out dxContext) < 0)
            { CleanupDxgi(); return false; }

            if (((DuplicateOutputDel)VT(dxOutput1, 22, typeof(DuplicateOutputDel)))
                (dxOutput1, dxDevice, out dxDuplication) < 0)
            { CleanupDxgi(); return false; }

            DXGI_OUTDUPL_DESC desc;
            ((GetDuplDescDel)VT(dxDuplication, 7, typeof(GetDuplDescDel)))
                (dxDuplication, out desc);
            dxWidth = (int)desc.Width;
            dxHeight = (int)desc.Height;

            D3D11_TEXTURE2D_DESC td = new D3D11_TEXTURE2D_DESC();
            td.Width = desc.Width;
            td.Height = desc.Height;
            td.MipLevels = 1;
            td.ArraySize = 1;
            td.Format = 87; // DXGI_FORMAT_B8G8R8A8_UNORM
            td.SampleCount = 1;
            td.Usage = 3; // D3D11_USAGE_STAGING
            td.CPUAccessFlags = 1; // D3D11_CPU_ACCESS_READ
            if (((CreateTexture2DDel)VT(dxDevice, 5, typeof(CreateTexture2DDel)))
                (dxDevice, ref td, IntPtr.Zero, out dxStaging) < 0)
            { CleanupDxgi(); return false; }

            return true;
        }
        catch { CleanupDxgi(); return false; }
    }

    static void CleanupDxgi()
    {
        Release(ref dxStaging);
        Release(ref dxDuplication);
        Release(ref dxContext);
        Release(ref dxDevice);
        Release(ref dxOutput1);
        Release(ref dxOutput);
        Release(ref dxAdapter);
        Release(ref dxFactory);
        dxWidth = 0; dxHeight = 0;
    }

    const int DXGI_WAIT_TIMEOUT = unchecked((int)0x887A0027);
    const int DXGI_ACCESS_LOST = unchecked((int)0x887A0026);

    // Returns: 1=captured, 0=timeout (no change), -1=error (needs reinit)
    static int CaptureDxgi(Bitmap bmp)
    {
        if (dxDuplication == IntPtr.Zero) return -1;
        DXGI_OUTDUPL_FRAME_INFO info;
        IntPtr resource = IntPtr.Zero;
        int hr = ((AcquireNextFrameDel)VT(dxDuplication, 8, typeof(AcquireNextFrameDel)))
            (dxDuplication, 0, out info, out resource);
        if (hr == DXGI_WAIT_TIMEOUT) return 0;
        if (hr < 0) return -1;

        bool ok = false;
        IntPtr texture = IntPtr.Zero;
        try
        {
            Guid iidTex = IID_ID3D11Texture2D;
            if (((QueryInterfaceDel)VT(resource, 0, typeof(QueryInterfaceDel)))
                (resource, ref iidTex, out texture) < 0) return -1;

            ((CopyResourceDel)VT(dxContext, 47, typeof(CopyResourceDel)))
                (dxContext, dxStaging, texture);

            D3D11_MAPPED_SUBRESOURCE mapped;
            if (((MapDel)VT(dxContext, 14, typeof(MapDel)))
                (dxContext, dxStaging, 0, 1, 0, out mapped) < 0) return -1;

            try
            {
                BitmapData bd = bmp.LockBits(new Rectangle(0, 0, dxWidth, dxHeight),
                    ImageLockMode.WriteOnly, PixelFormat.Format32bppRgb);
                try
                {
                    if (bd.Stride == (int)mapped.RowPitch)
                    {
                        CopyMemory(bd.Scan0, mapped.pData, (uint)(dxHeight * bd.Stride));
                    }
                    else
                    {
                        int rowBytes = dxWidth * 4;
                        for (int y = 0; y < dxHeight; y++)
                        {
                            IntPtr src = new IntPtr(mapped.pData.ToInt64() + y * (long)mapped.RowPitch);
                            IntPtr dst = new IntPtr(bd.Scan0.ToInt64() + y * (long)bd.Stride);
                            CopyMemory(dst, src, (uint)rowBytes);
                        }
                    }
                    ok = true;
                }
                finally { bmp.UnlockBits(bd); }
            }
            finally
            {
                ((UnmapDel)VT(dxContext, 15, typeof(UnmapDel)))(dxContext, dxStaging, 0);
            }
        }
        finally
        {
            Release(ref texture);
            Release(ref resource);
            ((ReleaseFrameDel)VT(dxDuplication, 14, typeof(ReleaseFrameDel)))(dxDuplication);
        }
        return ok ? 1 : -1;
    }

    // ==================== GDI+ Capture Fallback ====================

    static Graphics gdiGfx;

    static void CaptureGdi(Bitmap bmp, int w, int h)
    {
        if (gdiGfx == null) gdiGfx = Graphics.FromImage(bmp);
        gdiGfx.CopyFromScreen(0, 0, 0, 0, new Size(w, h));
    }

    static void ResetGdi()
    {
        if (gdiGfx != null) { gdiGfx.Dispose(); gdiGfx = null; }
    }

    // ==================== Cursor Drawing ====================

    static void DrawCursor(Bitmap bmp)
    {
        CURSORINFO ci = new CURSORINFO();
        ci.cbSize = Marshal.SizeOf(typeof(CURSORINFO));
        if (!GetCursorInfo(ref ci) || (ci.flags & 1) == 0) return;
        using (Graphics g = Graphics.FromImage(bmp))
        {
            IntPtr hdc = g.GetHdc();
            DrawIconEx(hdc, ci.ptScreenPos.x, ci.ptScreenPos.y, ci.hCursor,
                0, 0, 0, IntPtr.Zero, 3);
            g.ReleaseHdc(hdc);
        }
    }

    // ==================== Input Simulation ====================

    static void Glide(int x, int y)
    {
        POINT origin, now;
        if (!GetCursorPos(out origin)) throw new Exception("Cursor unavailable");
        double dx = x - origin.x, dy = y - origin.y;
        double dist = Math.Sqrt(dx * dx + dy * dy);
        if (dist == 0) return;
        double duration = Math.Min(60, 20 + dist * 0.04);
        Stopwatch timer = Stopwatch.StartNew();
        int px = origin.x, py = origin.y;
        while (true)
        {
            double t = Math.Min(1, timer.Elapsed.TotalMilliseconds / duration);
            double k = t * t * (3 - 2 * t);
            if (!GetCursorPos(out now) || now.x != px || now.y != py)
                throw new Exception("Cursor interrupted");
            px = (int)Math.Round(origin.x + dx * k);
            py = (int)Math.Round(origin.y + dy * k);
            if (!SetCursorPos(px, py)) throw new Exception("Cursor denied");
            if (t >= 1) break;
            Thread.Sleep(4);
        }
        if (!GetCursorPos(out now) || now.x != x || now.y != y)
            throw new Exception("Cursor constrained");
    }

    static void Chord(int[] keys)
    {
        foreach (int mod in new[] { 16, 17, 18, 91, 92 })
            if (GetAsyncKeyState(mod) < 0)
                throw new Exception("Release held modifiers");

        INPUT[] events = new INPUT[keys.Length * 2];
        for (int i = 0; i < keys.Length; i++)
        {
            ushort vk = (ushort)keys[i];
            uint fl = (vk >= 33 && vk <= 40) || vk == 45 || vk == 46 ? 1u : 0u;
            events[i] = new INPUT { type = 1, vk = vk, flags = fl };
            events[events.Length - 1 - i] = new INPUT { type = 1, vk = vk, flags = fl | 2u };
        }
        uint sent = SendInput((uint)events.Length, events, INPUT_SIZE);
        if (sent != events.Length)
        {
            if (sent > 0)
            {
                int held = Math.Min((int)sent, events.Length - (int)sent);
                INPUT[] release = new INPUT[held];
                Array.Copy(events, events.Length - held, release, 0, held);
                SendInput((uint)held, release, INPUT_SIZE);
            }
            throw new Exception("Key input denied");
        }
    }

    static void Send(string text, int wheel)
    {
        List<INPUT> list = new List<INPUT>();
        if (!string.IsNullOrEmpty(text))
        {
            foreach (char c in text)
            {
                list.Add(new INPUT { type = 1, scan = (ushort)c, flags = 4 });
                list.Add(new INPUT { type = 1, scan = (ushort)c, flags = 6 });
            }
        }
        else if (wheel != 0)
        {
            list.Add(new INPUT { time = (uint)wheel, mouseFlags = 2048 });
        }
        else
        {
            list.Add(new INPUT { mouseFlags = 2 });
            list.Add(new INPUT { mouseFlags = 4 });
        }
        if (SendInput((uint)list.Count, list.ToArray(), INPUT_SIZE) != list.Count)
            throw new Exception("Input denied");
    }

    // ==================== UI Automation ====================

    static TreeWalker walker = TreeWalker.ControlViewWalker;

    static bool Visible(string target, int dispW, int dispH)
    {
        System.Windows.Rect display = new System.Windows.Rect(0, 0, dispW, dispH);
        AutomationElement root;
        try { root = AutomationElement.FromHandle(GetForegroundWindow()); }
        catch { return false; }

        Queue<AutomationElement> queue = new Queue<AutomationElement>();
        queue.Enqueue(root);
        int budget = 300;
        while (queue.Count > 0)
        {
            AutomationElement item = queue.Dequeue();
            AutomationElement.AutomationElementInformation info = item.Current;
            if (info.IsOffscreen) continue;
            System.Windows.Rect rect = info.BoundingRectangle;
            string label = info.Name;
            if (rect.IntersectsWith(display) && label != null && label.Length < 160)
            {
                if (label.IndexOf(target, StringComparison.OrdinalIgnoreCase) >= 0)
                    return true;
                if (target == "contact form" &&
                    System.Text.RegularExpressions.Regex.IsMatch(label,
                        "contact (us|me)|get in touch", System.Text.RegularExpressions.RegexOptions.IgnoreCase))
                    return true;
            }
            AutomationElement child = walker.GetFirstChild(item);
            while (child != null && budget > 0)
            {
                queue.Enqueue(child);
                budget--;
                child = walker.GetNextSibling(child);
            }
        }
        return false;
    }

    // ==================== Minimal JSON Parsing ====================

    static string JStr(string json, string key)
    {
        string pat = "\"" + key + "\":";
        int i = json.IndexOf(pat);
        if (i < 0) return null;
        i += pat.Length;
        while (i < json.Length && json[i] == ' ') i++;
        if (i >= json.Length || json[i] != '"') return null;
        int start = ++i;
        StringBuilder sb = new StringBuilder();
        while (i < json.Length && json[i] != '"')
        {
            if (json[i] == '\\' && i + 1 < json.Length) { i++; }
            sb.Append(json[i++]);
        }
        return sb.ToString();
    }

    static int JInt(string json, string key, int def)
    {
        string pat = "\"" + key + "\":";
        int i = json.IndexOf(pat);
        if (i < 0) return def;
        i += pat.Length;
        while (i < json.Length && json[i] == ' ') i++;
        int start = i;
        if (i < json.Length && json[i] == '-') i++;
        while (i < json.Length && json[i] >= '0' && json[i] <= '9') i++;
        if (i == start) return def;
        return int.Parse(json.Substring(start, i - start));
    }

    static int[] JIntArr(string json, string key)
    {
        string pat = "\"" + key + "\":[";
        int i = json.IndexOf(pat);
        if (i < 0) return null;
        i += pat.Length;
        int end = json.IndexOf(']', i);
        if (end < 0) return null;
        string inner = json.Substring(i, end - i).Trim();
        if (inner.Length == 0) return new int[0];
        string[] parts = inner.Split(',');
        int[] result = new int[parts.Length];
        for (int j = 0; j < parts.Length; j++)
            result[j] = int.Parse(parts[j].Trim());
        return result;
    }

    // ==================== Main Loop ====================

    static void Main()
    {
        SetProcessDPIAware();

        // JPEG encoder setup
        ImageCodecInfo jpegCodec = null;
        foreach (ImageCodecInfo c in ImageCodecInfo.GetImageEncoders())
            if (c.MimeType == "image/jpeg") { jpegCodec = c; break; }
        EncoderParameters jpegParams = new EncoderParameters(1);
        jpegParams.Param[0] = new EncoderParameter(System.Drawing.Imaging.Encoder.Quality, 55L);
        MemoryStream jpegStream = new MemoryStream(262144);

        Stream stdout = Console.OpenStandardOutput();

        dxAvailable = InitDxgi();

        int capW = 0, capH = 0;
        Bitmap capBmp = null;

        string line;
        while ((line = Console.ReadLine()) != null)
        {
            string json = Encoding.UTF8.GetString(Convert.FromBase64String(line));
            string action = JStr(json, "action");
            int w = GetSystemMetrics(0);
            int h = GetSystemMetrics(1);

            int cmdW = JInt(json, "width", 0);
            if (cmdW != 0 && (w != cmdW || h != JInt(json, "height", 0)))
                throw new Exception("Display changed");

            bool found = false;

            // Execute action
            if (action == "key")
            {
                Chord(JIntArr(json, "keys"));
            }
            else if (action == "sequence")
            {
                IntPtr window = GetForegroundWindow();
                // Parse inputs array manually
                int idx = json.IndexOf("\"inputs\":[");
                if (idx >= 0)
                {
                    idx += 10;
                    bool first = true;
                    while (idx < json.Length && json[idx] != ']')
                    {
                        while (idx < json.Length && json[idx] != '{') idx++;
                        if (idx >= json.Length) break;
                        int brace = idx, depth = 0;
                        do
                        {
                            if (json[idx] == '{') depth++;
                            else if (json[idx] == '}') depth--;
                            idx++;
                        } while (depth > 0 && idx < json.Length);
                        string item = json.Substring(brace, idx - brace);

                        if (!first) Thread.Sleep(12);
                        first = false;
                        if (window == IntPtr.Zero || GetForegroundWindow() != window)
                            throw new Exception("Foreground changed");

                        int[] keys = JIntArr(item, "keys");
                        if (keys != null) Chord(keys);
                        else
                        {
                            string text = JStr(item, "text");
                            if (text != null) Send(text, 0);
                        }
                    }
                }
            }
            else if (action == "type")
            {
                Send(JStr(json, "text"), 0);
            }
            else if (action == "click" || action == "scroll")
            {
                System.Windows.Rect display = new System.Windows.Rect(0, 0, w, h);
                int x = JInt(json, "x", 0);
                int y = JInt(json, "y", 0);
                string target = JStr(json, "target");

                if (action == "click")
                {
                    Glide(x, y);
                    Send(null, 0);
                    if (target != null)
                    {
                        Stopwatch timer = Stopwatch.StartNew();
                        do
                        {
                            Thread.Sleep(40);
                            if (Visible(target, w, h)) { found = true; break; }
                        } while (timer.ElapsedMilliseconds < 2000);
                    }
                }
                else
                {
                    int delta = JInt(json, "delta", 4);
                    int steps = JInt(json, "steps", 1);
                    if (!SetCursorPos(x, y)) throw new Exception("Cursor denied");
                    for (int i = 0; i <= steps; i++)
                    {
                        if (target != null && Visible(target, w, h)) { found = true; break; }
                        if (i == steps) break;
                        Send(null, -120 * delta);
                        if (target != null) Thread.Sleep(80);
                    }
                }
            }

            if (action != "frame" && JStr(json, "target") == null)
                Thread.Sleep(16);

            // Reallocate capture bitmap if display size changed
            if (w != capW || h != capH)
            {
                if (capBmp != null) capBmp.Dispose();
                capBmp = new Bitmap(w, h, PixelFormat.Format32bppRgb);
                capW = w; capH = h;
                ResetGdi();
                if (dxAvailable) { CleanupDxgi(); dxAvailable = InitDxgi(); }
            }

            // Capture frame: try DXGI (non-blocking), fall back to GDI+
            bool captured = false;
            if (dxAvailable)
            {
                int dxResult;
                try { dxResult = CaptureDxgi(capBmp); }
                catch { dxResult = -1; }
                if (dxResult == 1)
                    captured = true;
                else if (dxResult == -1)
                {
                    CleanupDxgi();
                    dxAvailable = InitDxgi();
                }
                // dxResult == 0 means timeout (no change) — use GDI+ this frame
            }
            if (!captured)
            {
                try { CaptureGdi(capBmp, w, h); }
                catch
                {
                    capW = 0; capH = 0;
                    ResetGdi();
                    throw;
                }
            }

            DrawCursor(capBmp);

            // Encode JPEG
            jpegStream.SetLength(0);
            capBmp.Save(jpegStream, jpegCodec, jpegParams);
            int jpegLen = (int)jpegStream.Length;

            // Write binary response: [u32 w][u32 h][u8 found][u32 len][jpeg bytes]
            byte[] header = new byte[13];
            header[0] = (byte)w; header[1] = (byte)(w >> 8);
            header[2] = (byte)(w >> 16); header[3] = (byte)(w >> 24);
            header[4] = (byte)h; header[5] = (byte)(h >> 8);
            header[6] = (byte)(h >> 16); header[7] = (byte)(h >> 24);
            header[8] = found ? (byte)1 : (byte)0;
            header[9] = (byte)jpegLen; header[10] = (byte)(jpegLen >> 8);
            header[11] = (byte)(jpegLen >> 16); header[12] = (byte)(jpegLen >> 24);
            stdout.Write(header, 0, 13);
            stdout.Write(jpegStream.GetBuffer(), 0, jpegLen);
            stdout.Flush();
        }
    }
}
