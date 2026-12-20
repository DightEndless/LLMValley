using System;
using System.Drawing;
using System.Drawing.Drawing2D;
using System.IO;
using System.Runtime.InteropServices;
using System.Windows.Forms;

sealed partial class Valley
{
    [DllImport("user32.dll")] static extern bool ReleaseCapture();
    [DllImport("user32.dll")] static extern IntPtr SendMessage(IntPtr hwnd, int msg, IntPtr w, IntPtr l);
    readonly WoodBar bar = new WoodBar();
    bool fullscreen, returnMaximized;
    Rectangle normal;
    int rim;
    string Placement { get { return Path.Combine(profile, "window.txt"); } }

    void SetupFrame()
    {
        AutoScaleMode = AutoScaleMode.None;
        FormBorderStyle = FormBorderStyle.None;
        Icon = Icon.ExtractAssociatedIcon(Application.ExecutablePath);
        DoubleBuffered = true;
        BackColor = Color.FromArgb(75,44,26);
        using (var g = CreateGraphics()) rim = Math.Max(4, (int)Math.Round(g.DpiX/24));
        bar.Height = rim * 8;
        Controls.Add(bar);
        bar.Dock = DockStyle.Top;
        bar.Attach(this);
        normal = Bounds;
        UpdateFrame();
        Resize += delegate {
            if (WindowState == FormWindowState.Minimized) return;
            UpdateFrame();
        };
        KeyPreview = true;
        KeyDown += (s,e) => { if (e.KeyCode == Keys.F11) { e.Handled = true; ToggleFull(); } };
    }

    void UpdateFrame()
    {
        bool max = WindowState == FormWindowState.Maximized;
        Padding = new Padding(fullscreen || max ? 0 : rim);
        bar.Visible = !fullscreen;
        bar.Maximized = max;
        bar.Invalidate();
    }

    void MaximizeOrRestore()
    {
        if (fullscreen) return;
        if (WindowState == FormWindowState.Maximized) WindowState = FormWindowState.Normal;
        else {
            MaximizedBounds = Screen.FromControl(this).WorkingArea;
            WindowState = FormWindowState.Maximized;
        }
    }

    void ToggleFull()
    {
        if (closing || WindowState == FormWindowState.Minimized) return;
        if (!fullscreen) {
            var screen = Screen.FromControl(this);
            returnMaximized = WindowState == FormWindowState.Maximized;
            if (returnMaximized) WindowState = FormWindowState.Normal;
            normal = Bounds;
            fullscreen = true;
            Bounds = screen.Bounds;
        } else {
            fullscreen = false;
            Bounds = normal;
            if (returnMaximized) MaximizeOrRestore();
        }
        UpdateFrame();
    }

    protected override void WndProc(ref Message m)
    {
        if (m.Msg == 0x84 && !fullscreen && WindowState == FormWindowState.Normal) {
            int xy = (int)m.LParam.ToInt64();
            var p = PointToClient(new Point((short)xy, (short)(xy >> 16)));
            int x = p.X < rim ? -1 : p.X >= Width-rim ? 1 : 0;
            int y = p.Y < rim ? -1 : p.Y >= Height-rim ? 1 : 0;
            if (x != 0 || y != 0) {
                // WM_NCHITTEST: let Windows perform the resize and select the cursor.
                m.Result = (IntPtr)(y < 0 ? 13+x : y > 0 ? 16+x : x < 0 ? 10 : 11);
                return;
            }
        }
        base.WndProc(ref m);
    }

    void RestorePlacement()
    {
        if (!File.Exists(Placement)) return;
        try {
            string[] fields = File.ReadAllText(Placement).Split(',');
            if (fields.Length != 5) return;
            int[] a = new int[5];
            for (int i=0;i<a.Length;i++) if (!int.TryParse(fields[i],out a[i])) return;
            var rect = new Rectangle(a[0],a[1],a[2],a[3]);
            var area = Screen.FromRectangle(rect).WorkingArea;
            int w = Math.Min(area.Width,Math.Max(MinimumSize.Width,rect.Width));
            int h = Math.Min(area.Height,Math.Max(MinimumSize.Height,rect.Height));
            Bounds = new Rectangle(Math.Max(area.Left,Math.Min(area.Right-w,rect.X)),
                Math.Max(area.Top,Math.Min(area.Bottom-h,rect.Y)),w,h);
            if (a[4]==1) MaximizeOrRestore();
        } catch (IOException) { } catch (UnauthorizedAccessException) { }
    }

    void SavePlacement()
    {
        bool max = fullscreen ? returnMaximized : WindowState == FormWindowState.Maximized;
        var b = fullscreen ? normal : WindowState == FormWindowState.Normal ? Bounds : RestoreBounds;
        try { File.WriteAllText(Placement,string.Join(",",b.X,b.Y,b.Width,b.Height,max?1:0)); }
        catch (IOException) { } catch (UnauthorizedAccessException) { }
    }

    sealed class WoodBar : Control
    {
        public bool Maximized;
        public WoodBar() { DoubleBuffered = true; }
        public void Attach(Valley form)
        {
            var tip = new ToolTip();
            string[] names = { "关闭", "最大化 / 还原", "最小化", "全屏 (F11)" };
            for (int i=3;i>=0;i--) {
                int n=i;
                var b = new CaptionButton(n,this) { Dock=DockStyle.Right, Width=Height*4/3, AccessibleName=names[n] };
                tip.SetToolTip(b,names[n]);
                b.Click += delegate {
                    if (n==0) form.Close();
                    if (n==1) form.MaximizeOrRestore();
                    if (n==2) form.WindowState=FormWindowState.Minimized;
                    if (n==3) form.ToggleFull();
                };
                Controls.Add(b);
            }
            MouseDown += (s,e) => {
                if (e.Button!=MouseButtons.Left) return;
                if (e.Clicks==2) { form.MaximizeOrRestore(); return; }
                if (Maximized) {
                    var mouse=Cursor.Position;
                    double anchor=(double)e.X/Width;
                    form.MaximizeOrRestore();
                    form.Location=new Point(mouse.X-(int)(form.Width*anchor),mouse.Y-e.Y);
                }
                ReleaseCapture();
                SendMessage(form.Handle,0xA1,(IntPtr)2,IntPtr.Zero);
            };
            form.TextChanged += delegate { Invalidate(); };
            Disposed += delegate { tip.Dispose(); };
        }
        public static void PaintWood(Graphics g, Rectangle bounds)
        {
            if (bounds.IsEmpty || bounds.Width<1 || bounds.Height<1) return;
            using (var wood=new LinearGradientBrush(bounds,Color.FromArgb(108,70,40),Color.FromArgb(66,39,24),90f))
                g.FillRectangle(wood,bounds);
            using (var grain=new Pen(Color.FromArgb(12,255,211,132)))
                for(int y=1;y<bounds.Height;y+=5) g.DrawLine(grain,0,y,bounds.Width,y);
            g.DrawLine(Pens.BurlyWood,0,bounds.Height-1,bounds.Width,bounds.Height-1);
        }
        protected override void OnPaint(PaintEventArgs e)
        {
            var g=e.Graphics;
            PaintWood(g,ClientRectangle);
            int h=Height;
            g.InterpolationMode=InterpolationMode.HighQualityBicubic;
            g.DrawImage(Splash.Sprout,h/4,h/8,3*h/4,3*h/4);
            using(var font=new Font("Microsoft YaHei UI",h*.39f,FontStyle.Bold,GraphicsUnit.Pixel))
                TextRenderer.DrawText(g,FindForm().Text,font,new Rectangle(h+h/5,0,Width-7*h,h),
                    Color.FromArgb(255,236,196),TextFormatFlags.VerticalCenter|TextFormatFlags.EndEllipsis|TextFormatFlags.SingleLine);
        }
    }

    sealed partial class CaptionButton : Button
    {
        readonly int n;
        readonly WoodBar bar;
        bool hovered;
        public CaptionButton(int index,WoodBar owner)
        {
            n=index; bar=owner;
            TabStop=false;
            // Button skips its standard background pass when owner-painted.
            // Always cover the entire buffer, even on a hover-only repaint.
            SetStyle(ControlStyles.UserPaint | ControlStyles.Opaque |
                ControlStyles.AllPaintingInWmPaint | ControlStyles.OptimizedDoubleBuffer |
                ControlStyles.ResizeRedraw, true);
            bar.Invalidated += delegate { Invalidate(); };
        }
        protected override void OnMouseEnter(EventArgs e)
        {
            base.OnMouseEnter(e);
            hovered=true;
            Invalidate();
        }
        protected override void OnMouseLeave(EventArgs e)
        {
            base.OnMouseLeave(e);
            hovered=false;
            Invalidate();
        }
        protected override void OnVisibleChanged(EventArgs e)
        {
            hovered=false;
            base.OnVisibleChanged(e);
        }
        protected override void OnPaint(PaintEventArgs e)
        {
            var g=e.Graphics;
            if (hovered) {
                using(var fill=new SolidBrush(n==0 ? Color.FromArgb(175,64,40) : Color.FromArgb(144,99,55)))
                    g.FillRectangle(fill,ClientRectangle);
            } else WoodBar.PaintWood(g,ClientRectangle);
            var state=g.Save();
            int r=Height/6;
            g.TranslateTransform(Width/2,Height/2);
            using(var pen=new Pen(Color.Bisque,Math.Max(2,Height/17))) {
                if(n==0) { g.DrawLine(pen,-r,-r,r,r); g.DrawLine(pen,-r,r,r,-r); }
                if(n==1 && !bar.Maximized) g.DrawRectangle(pen,-r,-r,2*r,2*r);
                if(n==1 && bar.Maximized) {
                    g.DrawRectangle(pen,-r,-r+3,2*r-3,2*r-3);
                    g.DrawLines(pen,new[]{new Point(-r+3,-r),new Point(r,-r),new Point(r,r-3)});
                }
                if(n==2) g.DrawLine(pen,-r,2,r,2);
                if(n==3) for(int i=0;i<4;i++){
                    g.DrawLines(pen,new[]{new Point(-r-1,-3),new Point(-r-1,-r-1),new Point(-3,-r-1)});
                    g.RotateTransform(90);
                }
            }
            g.Restore(state);
        }
    }
}
