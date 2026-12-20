using System;
using System.Diagnostics;
using System.Drawing;
using System.Drawing.Drawing2D;
using System.IO;
using System.Windows.Forms;

// Draw before WebView2 starts. Terrain is static; only the clouds, chick and logo move.
sealed class Splash : Control
{
    public static readonly Image Sprout = Image.FromStream(typeof(Splash).Assembly.GetManifestResourceStream("sprout.png"));
    readonly Image logo = Image.FromFile(Path.Combine(AppDomain.CurrentDomain.BaseDirectory,"game/assets/brand/llm-valley-logo-v1.png"));
    readonly Timer timer = new Timer { Interval = 33 };
    readonly Stopwatch clock = Stopwatch.StartNew();
    readonly bool animate = SystemInformation.IsMenuAnimationEnabled;
    Bitmap hills;
    public int Stage;
    static readonly string[] Labels = { "正在启动本地服务", "正在打开游戏窗口", "正在载入山谷" };
    public Splash()
    {
        Dock=DockStyle.Fill;
        DoubleBuffered=true;
        ResizeRedraw=true;
        timer.Tick += delegate { Invalidate(); };
        if (animate) timer.Start();
    }
    protected override void Dispose(bool disposing)
    {
        if (disposing) {
            timer.Dispose();
            logo.Dispose();
            if(hills!=null) hills.Dispose();
        }
        base.Dispose(disposing);
    }
    static void Box(Graphics g,int rgb,int x,int y,int w,int h)
    {
        using (var b=new SolidBrush(Color.FromArgb(rgb | unchecked((int)0xff000000)))) g.FillRectangle(b,x,y,w,h);
    }
    static void Pine(Graphics g,int x,int y,int h,int green,int light)
    {
        if (green!=light) Box(g,0x655039,x-1,y-5,2,6);
        for(int i=0;i<3;i++){
            int r=(i+2)*h/15;
            int top=y-h+i*h/5;
            for(int t=0;t<h/2;t+=2) {
                int w=1+t*r*2/h;
                Box(g,green,x-w,top+t,w*2,2);
                Box(g,light,x-w,top+t,w,2);
            }
        }
    }
    static void Landscape(Graphics g,int w,int h)
    {
        var rng=new Random(39);
        for(int layer=0;layer<4;layer++){
            int color=new[]{0xcbdcc0,0x94c9ac,0x5ea896,0x347d72}[layer];
            for(int x=0;x<w;x+=3){
                double a=x*1.0/w;
                int rise=(int)(h*(.08+.025*Math.Sin(24*a+layer*3)+.024*Math.Cos(40*a+layer)
                    +Math.Pow(2*a-1,2)*(.27-.04*layer)-layer*.018));
                int y=h-h/9-rise/2*2;
                Box(g,color,x,y,3,h-y);
                if(layer==0 && rise>h*.24) Box(g,0xfff4d6,x,y,3,rise-(int)(h*.24));
                if(layer>=2 && rng.Next(3)==0) Pine(g,x,y+2,rng.Next(6,13),color,color);
            }
        }
        int ground=h-h/10;
        for(int x=0;x<w;x+=3){
            int y=ground-3-(int)(6*Math.Sin(14.0*x/w)+10*Math.Pow(2.0*x/w-1,2));
            Box(g,0xa3c85c,x,y,3,h-y);
            Box(g,0xd4de77,x,y,3,2);
            if(Math.Abs(x-w/2)>w*.23 && rng.Next(6)==0) Pine(g,x,y,rng.Next(13,33),0x276754,0x43875a);
        }
        int left=w/6;
        for(int j=0;j<7;j++) {
            int x=left-17+j*5+(j>2?32:0);
            Box(g,0x996135,x,ground-9,2,8);
            Box(g,0xffd098,x,ground-10,2,2);
            Box(g,0xbd844d,x,ground-6,5,2);
        }
        Box(g,0xac6336,left,ground-19,27,16);
        Box(g,0xffdf99,left+2,ground-19,25,15);
        Box(g,0x69422e,left+6,ground-13,6,10);
        Box(g,0x995837,left+16,ground-14,8,7);
        Box(g,0xffbb45,left+17,ground-13,6,5);
        Box(g,0x9e632d,left+19,ground-13,1,5);
        Box(g,0x9e632d,left+17,ground-11,6,1);
        Box(g,0xffc75c,left+10,ground-9,1,1);
        Box(g,0x854430,left+7,ground-31,4,9);
        Box(g,0x673c2f,left+6,ground-32,6,2);
        for(int i=0;i<6;i++){
            Box(g,0x91392a,left+6-i*2,ground-27+i*2,15+4*i,4);
            Box(g,0xef6438,left+6-i*2,ground-28+i*2,15+4*i,2);
        }
        for(int x=0;x<w;x+=2){
            int y=ground+3+(int)(3*Math.Sin(12.0*x/w));
            Box(g,0xf2c478,x,y,2,6);
            Box(g,0xffe5a2,x,y,2,2);
            Box(g,0x669b47,x,y+6,2,h-y);
            if(rng.Next(3)==0) {
                int top=y+6+rng.Next(1,Math.Max(2,h-y-6));
                Box(g,0x458547,x,top,1,4);
                Box(g,rng.Next(2)==0?0xffcd51:0xfff4c9,x-1,top,3,2);
            }
        }
    }
    protected override void OnPaint(PaintEventArgs e)
    {
        if(Width<100 || Height<100) return;
        var g=e.Graphics;
        double t=animate ? clock.Elapsed.TotalSeconds : 1.2;
        int unit=Math.Max(2,Height/210), w=Width/unit+1,h=Height/unit+1;
        using(var sky=new LinearGradientBrush(ClientRectangle,Color.FromArgb(255,248,220),Color.FromArgb(255,218,154),90f))
            g.FillRectangle(sky,ClientRectangle);
        g.ScaleTransform(unit,unit);
        int sunX=w*81/100, sunY=h*32/100, radius=h/14;
        for(int row=-radius;row<=radius;row+=2) {
            int radiusX=(int)Math.Sqrt(radius*radius-row*row);
            Box(g,0xffce67,sunX-radiusX,sunY+row,2*radiusX,2);
        }
        for(int i=0;i<6;i++){
            int x=(int)((w*(.08+.19*i)+t*(i%2+1)*2)%(w+54))-24, y=h*(13+i*19%42)/100;
            Box(g,0xfffbea,x,y,34,4); Box(g,0xfffbea,x+7,y-4,21,5); Box(g,0xfffbea,x+12,y-7,9,4);
        }
        if(hills==null || hills.Width!=w || hills.Height!=h) {
            if(hills!=null) hills.Dispose();
            hills=new Bitmap(w,h);
            using(var bg=Graphics.FromImage(hills)) Landscape(bg,w,h);
        }
        g.InterpolationMode=InterpolationMode.NearestNeighbor;
        g.PixelOffsetMode=PixelOffsetMode.Half;
        g.DrawImage(hills,0,0,w,h);
        int cx=(int)((w*.25+t*23)%(w+20))-10,cy=h-h/10+5+(int)(3*Math.Sin(12.0*cx/w));
        int leg=((int)(t*8)%2);
        Box(g,0xc78c4c,cx-5,cy+1,11,1);
        Box(g,0x934d29,cx-2-leg,cy-2,1,3); Box(g,0x934d29,cx+2+leg,cy-2,1,3);
        cy-=leg;
        Box(g,0xf5a32f,cx-5,cy-7,10,6);
        Box(g,0xffe564,cx-6,cy-8,11,5); Box(g,0xffe564,cx,cy-12,7,9);
        Box(g,0xfff1ab,cx-5,cy-7,5,3); Box(g,0xde6a2b,cx+7,cy-8,3,2);
        Box(g,0x552e24,cx+4,cy-10,2,2);
        Box(g,0xff994a,cx+2,cy-8,2,1);
        g.ResetTransform();
        g.InterpolationMode=InterpolationMode.HighQualityBicubic;
        double ease=Math.Min(1,t*2.2);
        int width=(int)(Math.Min(Width*.57,Height*.92)*(1-.12*Math.Pow(1-ease,3)));
        int height=width*logo.Height/logo.Width;
        int top=(int)(Height*(.37+.045*Math.Pow(1-ease,3)+.005*Math.Sin(t*3)))-height/2;
        g.DrawImage(logo,(Width-width)/2,top,width,height);
        int mid=Width/2, line=(int)(Height*.685);
        for(int i=0;i<3;i++) Box(g,i<=Stage?0x357862:0xdbae73,mid+(i-1)*34-14,line,28,4);
        using(var font=new Font("Microsoft YaHei UI",Math.Max(13,Height/48),FontStyle.Bold,GraphicsUnit.Pixel))
            TextRenderer.DrawText(g,Labels[Stage],font,new Rectangle(0,line+6,Width,Height/16),Color.FromArgb(88,58,34),TextFormatFlags.HorizontalCenter|TextFormatFlags.VerticalCenter);
    }
}
