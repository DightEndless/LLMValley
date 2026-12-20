using System;
using System.IO;
using System.Drawing;

using System.Runtime.InteropServices;
using System.Windows.Forms;
using Microsoft.Web.WebView2.Core;
using Microsoft.Web.WebView2.WinForms;

sealed class Companion : Form {
    [DllImport("user32.dll")] static extern bool SetProcessDpiAwarenessContext(IntPtr mode);
    [DllImport("user32.dll")] static extern uint GetDpiForWindow(IntPtr hwnd);
    [DllImport("user32.dll")] static extern bool UpdateLayeredWindow(IntPtr hwnd,IntPtr dst,ref Point pos,ref Size size,IntPtr src,ref Point origin,int key,ref int blend,int flags);
    [DllImport("gdi32.dll")] static extern IntPtr CreateCompatibleDC(IntPtr dc);
    [DllImport("gdi32.dll")] static extern IntPtr SelectObject(IntPtr dc,IntPtr obj);
    [DllImport("gdi32.dll")] static extern bool DeleteObject(IntPtr obj);
    [DllImport("gdi32.dll")] static extern bool DeleteDC(IntPtr dc);

    [DllImport("gdi32.dll")] static extern IntPtr CreateDIBSection(IntPtr dc,int[] header,uint usage,out IntPtr bits,SafeHandle mapping,uint offset);
    CoreWebView2SharedBuffer buffer;
    IntPtr dc,bmp,prev;
    int side;
    WebView2 web=new WebView2();
    readonly Timer reclaim=new Timer{Interval=30000};
    public bool Rendering {get{return buffer!=null && !web.IsDisposed;}}
    const int AmbientMs=30, InteractionMs=15;
    readonly Timer clock=new Timer {Interval=AmbientMs};
    readonly System.Diagnostics.Stopwatch time=System.Diagnostics.Stopwatch.StartNew();
    long activeUntil;
    int lastX,frames;
    [DllImport("user32.dll")] static extern bool SetProp(IntPtr window,string key,IntPtr value);
    readonly NotifyIcon tray=new NotifyIcon();
    readonly ContextMenuStrip menu=new ContextMenuStrip();
    Point grab,down;
    bool dragging,busy,pressed;
    string tap,gesture,lastScene;
    public event Action<string> Interacted;
    void React(string key){
        gesture=key;
        activeUntil=time.ElapsedMilliseconds+1800;
        if(Interacted!=null && key!="poke" && key!="flick" && key!="pick")Interacted(key=="rub"?"pat":key);
    }
    readonly ToolStripMenuItem moment=new ToolStripMenuItem();
    readonly ToolStripMenuItem extra=new ToolStripMenuItem();
    readonly ToolStripMenuItem umbrella=new ToolStripMenuItem("撑一会儿伞");
    void Moments(){
        string label=null,key=null;
        switch(lastScene){
            case "sleep":label="掖好被子";key="quilt";break;
            case "fish":label="陪着等鱼上钩";key="wait";break;
            case "eat":label="祝用餐愉快";key="meal";break;
            case "cook":label="夸手艺真香";key="cook";break;
            case "tv":label="陪着看电视";key="tv";break;
            case "phone":label="轻轻挥手";key="wave";break;
            case "sit":label="坐一会儿";key="sit";break;
            case "mine":label="为采矿加油";key="cheer";break;
            case "water":case "till":case "plant":case "harvest":label="递杯水";key="water";break;
        }
        moment.Visible=key!=null;moment.Tag=key;moment.Text=label;
        extra.Visible=key=="water" || key=="quilt";
        extra.Text=key=="water"?"擦擦汗":"道晚安";
        extra.Tag=key=="water"?"wipe":"night";
        umbrella.Visible=climate!=null && climate.Contains("\"outdoors\":true") &&
            (climate.Contains("\"rain\"") || climate.Contains("\"storm\"")) &&
            Array.IndexOf(new[]{"sleep","eat","journal","mine","craft","tv","cook"},lastScene)<0;
    }
    internal readonly PetChat Chat;
    int scale=224;
    string layoutFile;
    readonly ToolStripMenuItem eco=new ToolStripMenuItem("节能模式"){CheckOnClick=true};
    readonly ToolStripMenuItem pass=new ToolStripMenuItem("鼠标穿透"){CheckOnClick=true};
    [DllImport("user32.dll")] static extern int SetWindowLong(IntPtr hwnd,int index,int value);
    public bool Passing {get{return pass.Checked;}}
    public void EnableMouse(){pass.Checked=false;}
    void Defaults(){
        EnableMouse();
        Chat.Configure(PetChat.Notice.Preview,false);
        eco.Checked=false;
        scale=224;
        walk.Checked=roam=avoid.Checked=true;
        Home();
    }
    readonly ToolStripMenuItem avoid=new ToolStripMenuItem("全屏时自动隐藏"){Checked=true,CheckOnClick=true};
    readonly Timer foreground=new Timer{Interval=750};
    bool sheltered;
    public bool CanRotate {get{return Visible && !pressed && !menu.Visible && !Chat.Occupied && !click.Enabled && time.ElapsedMilliseconds>=activeUntil;}}
    [DllImport("user32.dll")] static extern IntPtr GetForegroundWindow();
    [DllImport("user32.dll")] static extern IntPtr GetShellWindow();
    [DllImport("user32.dll")] static extern bool GetWindowRect(IntPtr hwnd,out NativeRect rect);
    [DllImport("user32.dll")] static extern int GetWindowLong(IntPtr hwnd,int index);
    [DllImport("user32.dll",CharSet=CharSet.Unicode)] static extern int GetClassName(IntPtr hwnd,System.Text.StringBuilder name,int size);
    struct NativeRect {public int left,top,right,bottom;}
    bool Covered(){
        var h=GetForegroundWindow();
        NativeRect r;
        if(h==IntPtr.Zero || h==GetShellWindow() || !GetWindowRect(h,out r))return false;
        var b=Screen.FromControl(this).Bounds;
        if(r.left>b.Left || r.top>b.Top || r.right<b.Right || r.bottom<b.Bottom)return false;
        if((GetWindowLong(h,-16)&0xc00000)==0xc00000)return false;
        var name=new System.Text.StringBuilder(128);
        GetClassName(h,name,name.Capacity);
        return name.ToString()!="WorkerW" && name.ToString()!="Progman";
    }
    void Shelter(bool full){
        if(full && Visible && !pressed && !menu.Visible){sheltered=true;Hide();}
        else if(!full && sheltered){sheltered=false;Show();Fit();}
    }
    void Remember(){
        if(layoutFile==null)return;
        var screen=Screen.FromControl(this);
        var a=screen.WorkingArea;
        try{
            using(var w=new BinaryWriter(File.Create(layoutFile))){
                w.Write(screen.DeviceName);
                w.Write(((pairAnchor ?? Location).X-a.Left)/(double)Math.Max(1,a.Width-Width));
                w.Write(((pairAnchor ?? Location).Y-a.Top)/(double)Math.Max(1,a.Height-Height));
                w.Write(scale);w.Write(roam);w.Write(avoid.Checked);
                w.Write(eco.Checked);w.Write((byte)Chat.Level);
            }
        }catch(IOException){}catch(UnauthorizedAccessException){}
    }
    void RestoreLayout(){
        if(layoutFile==null || !File.Exists(layoutFile))return;
        try{
            using(var r=new BinaryReader(File.OpenRead(layoutFile))){
                var device=r.ReadString();
                var screen=Array.Find(Screen.AllScreens,s=>s.DeviceName==device)??Screen.PrimaryScreen;
                double x=r.ReadDouble(),y=r.ReadDouble();
                int size=r.ReadInt32();
                bool walking=r.ReadBoolean(),hide=r.ReadBoolean();
                if(!(x>=0 && x<=1 && y>=0 && y<=1) || (size!=192 && size!=224 && size!=288))return;
                scale=size;walk.Checked=roam=walking;avoid.Checked=hide;
                if(r.BaseStream.Length-r.BaseStream.Position>=2){
                    eco.Checked=r.ReadBoolean();
                    byte level=r.ReadByte();
                    if(level<=2)Chat.Configure((PetChat.Notice)level,Passing);
                }
                var a=screen.WorkingArea;
                Location=new Point(a.Left,a.Top);
                int w=(int)(scale*GetDpiForWindow(Handle)/96);
                Bounds=new Rectangle(a.Left+(int)Math.Round(x*(a.Width-w)),a.Top+(int)Math.Round(y*(a.Height-w)),w,w);
            }
        }catch(IOException){}catch(UnauthorizedAccessException){}catch(FormatException){}
    }
    bool roam=true;
    double elapsed,travel;
    long previous;
    int direction=-1;
    readonly ToolStripMenuItem walk=new ToolStripMenuItem("沿任务栏散步"){Checked=true};
#if PET_ONLY
    int previewSeason=-1;
#endif
    internal string ResidentId;
    // 结伴时只借用屏幕位置，持久化和解散后仍以玩家拖放的位置为准。
    Point? pairAnchor;
    void LeavePair(){
        if(!pairAnchor.HasValue)return;
        Location=pairAnchor.Value;
        pairAnchor=null;
    }
    string peerId,previousScene;
    bool speaking;
    public void Partner(string peer,bool speaker){
        if(peer!=peerId)LeavePair();
        peerId=peer;speaking=speaker;
    }
    string Together(string scene){
        if(scene!="fish" && scene!="talk")LeavePair();
        previousScene=scene;
        if(scene=="phone")return speaking?"phone:out":"phone:in";
        if((scene!="fish" && scene!="talk") || peerId==null || menu.Visible)return scene;
        foreach(var p in group){
            if(p==this || p.ResidentId!=peerId || p.peerId!=ResidentId || !p.Visible ||
                p.previousScene!=scene || p.menu.Visible || p.dragging || p.pressed || pressed ||
                Width!=p.Width || Screen.FromControl(this).DeviceName!=Screen.FromControl(p).DeviceName)continue;
            int sign=Left<p.Left || (Left==p.Left && String.CompareOrdinal(ResidentId,p.ResidentId)<0)?1:-1;
            int dx=p.Left-sign*Width-Left,dy=p.Top-Top;
            if((!roam || !p.roam) && (Math.Abs(dx)>Width*3/2 || Math.Abs(dy)>Height))return scene;
            if(dx!=0 || dy!=0){
                if(!roam && !pairAnchor.HasValue)pairAnchor=Location;
                int step=Math.Max(2,Width/20);
                var area=Screen.FromControl(this).WorkingArea;
                var next=new Rectangle(Left+Math.Max(-step,Math.Min(step,dx)),Top+Math.Max(-step,Math.Min(step,dy)),Width,Height);
                if(area.Contains(next) && !Blocked(next,p))Location=next.Location;
                else{
                    var horiz=new Rectangle(Left+Math.Max(-step,Math.Min(step,dx)),Top,Width,Height);
                    var vert=new Rectangle(Left,Top+Math.Max(-step,Math.Min(step,dy)),Width,Height);
                    if(dx!=0 && area.Contains(horiz) && !Blocked(horiz,p))Location=horiz.Location;
                    else if(dy!=0 && area.Contains(vert) && !Blocked(vert,p))Location=vert.Location;
                }
                return scene;
            }
            return scene+(sign>0?":left":":right")+(speaking?":out":":in");
        }
        if(!menu.Visible && !pressed)LeavePair();
        return scene;
    }
    string Motion(){
        long now=time.ElapsedMilliseconds;
        double dt=Math.Min(.08,(now-previous)*.001);
        previous=now;
        if(dragging)return "drag:"+(Left-lastX);
        if(gesture!=null){var key=gesture;gesture=null;return "react:"+key;}
#if SMOKE
        if(BenchmarkScene!=null)return BenchmarkScene;
#endif
#if PET_ONLY
        int index=(int)(now/5000%4);
        if(previewSeason!=index){
            previewSeason=index;
            string season=new[]{"spring","summer","autumn","winter"}[index];
            string weather=new[]{"sunny","rain","sunny","snow"}[index];
            Sync(activity,appearance,"{\"season\":\""+season+"\",\"weather\":\""+weather+"\",\"outdoors\":true,\"festival\":"+(index==2?"\"秋日庆典\"":"null")+"}",index==2?"秋日庆典（预览）":null);
        }
        if(activity=="cycle"){
            if(group.Count==2){
                int beat=(int)(Environment.TickCount & int.MaxValue)%20000;
                Partner(previewDragon?"whale":"dragon",previewDragon==(beat%5000<2500));
                if(beat<15000)return Together(beat<5000?"phone":beat<10000?"talk":"fish");
            }
            previousScene=null;
            return scenes[(now/5000+(previewDragon?5:0))%scenes.Length];
        }
#endif
        if(Array.IndexOf(scenes,activity)>=0)return Together(activity);
        LeavePair();
        previousScene=null;
        if(!roam || pressed || menu.Visible || now<activeUntil)return "idle";
        elapsed+=dt;
        if(idlePhaseEnd<=0 || elapsed>=idlePhaseEnd){
            elapsed=0;
            travel=0;
            int roll=idleRng.Next(100);
            if(idleMode=="walk"){
                // After walking, prefer standing/looking around or occasionally resting
                if(roll<55){idleMode="idle";idlePhaseEnd=5.0+idleRng.NextDouble()*7.0;}
                else{idleMode="sit";idlePhaseEnd=8.0+idleRng.NextDouble()*8.0;}
            }else if(idleMode=="sit"){
                idleMode="idle";
                idlePhaseEnd=4.0+idleRng.NextDouble()*6.0;
            }else{
                if(roll<42){
                    idleMode="walk";
                    idlePhaseEnd=2.2+idleRng.NextDouble()*3.3;
                    if(idleRng.Next(100)<45)direction=-direction;
                }else if(roll<72){
                    idleMode="sit";
                    idlePhaseEnd=7.0+idleRng.NextDouble()*9.0;
                }else{
                    idleMode="idle";
                    idlePhaseEnd=5.0+idleRng.NextDouble()*7.0;
                }
            }
        }
        if(idleMode=="sit")return "sit";
        if(idleMode!="walk")return "idle";
        var area=Screen.FromControl(this).WorkingArea;
        double pace=Math.Min(1,Math.Min(elapsed*2.5,(idlePhaseEnd-elapsed)*2.5));
        double next=travel+dt*pace*Width*.28;
        int x=Left+direction*((int)next-(int)travel);
        if(x<area.Left || x+Width>area.Right || Blocked(new Rectangle(x,Top,Width,Height))){
            direction=-direction;
            idleMode="idle";
            elapsed=0;
            idlePhaseEnd=4.5+idleRng.NextDouble()*5.5;
            return "idle";
        }
        travel=next;
        Left=x;
        return "walk:"+direction+":"+(int)travel;
    }
    readonly Random idleRng=new Random();
    string idleMode="idle";
    double idlePhaseEnd=0;

    string appearance;
    static readonly string[] scenes={"water","eat","mine","sleep","shop","phone","livestock","craft","talk","journal","till","plant","harvest","forage","fish","tv","cook"};
    string activity;
    public bool Synced {get;private set;}
    string climate;
    public event Action ReturnRequested;
    readonly Timer click=new Timer{Interval=SystemInformation.DoubleClickTime};
    Point prior;
    bool second;
    readonly ToolStripMenuItem holiday=new ToolStripMenuItem{Enabled=false,Visible=false};
    public void Sync(string action,string look,string sky=null,string festival=null){
        Synced=look!=null;
        activity=action;
        holiday.Text=festival;
        holiday.Visible=!String.IsNullOrEmpty(festival);
        if(sky!=climate && !web.IsDisposed && web.CoreWebView2!=null){
            web.CoreWebView2.PostWebMessageAsJson("{\"climate\":"+(sky??"null")+"}");
            climate=sky;
        }
        if(look==null)return;
        if(look==appearance)return;
        web.CoreWebView2.PostWebMessageAsJson("{\"appearance\":"+look+"}");
        appearance=look;
    }
    readonly CoreWebView2Environment shared;
    internal CoreWebView2Environment Runtime {get{return shared;}}
    public int Frames {get{return frames;}}
    public void Recall(){EnableMouse();Home();}
#if PET_ONLY
    bool previewDragon;
    [STAThread] static void Main(){
        SetProcessDpiAwarenessContext(new IntPtr(-4));
        Application.EnableVisualStyles();
        using(var pet=new Companion()){
            if(Array.IndexOf(Environment.GetCommandLineArgs(),"--pair")>=0){
                pet.ResidentId="whale";
                var friend=new Companion(null,"小白"){previewDragon=true,ResidentId="dragon"};
                pet.Shown+=(s,e)=>friend.Show();
                pet.FormClosed+=(s,e)=>{if(!friend.IsDisposed)friend.Close();};
            }
            Application.Run(pet);
        }
    }
#endif
    protected override bool ShowWithoutActivation {get{return true;}}
    protected override CreateParams CreateParams {
        get {var p=base.CreateParams; p.ExStyle|=0x08080080; return p;}
    }
    protected override void WndProc(ref Message m){
        if(m.Msg==0x21){m.Result=new IntPtr(3);return;}
        base.WndProc(ref m);
        if(m.Msg==0x7e && Visible) Fit();
    }
    public Companion(CoreWebView2Environment environment=null,string name="小深",string saved=null,string layout=null){
        layoutFile=layout;
        appearance=saved;
        shared=environment;
        Text="桌面陪伴 · "+name;
        Chat=new PetChat(this,name);
        menu.Renderer=new ValleyMenu();
        menu.Font=new Font("Microsoft YaHei UI",10);
        menu.Items.Add("和"+name.Replace("&","&&")+"聊天",null,(s,e)=>Chat.Open()).Name="chat";
        moment.Name="moment";umbrella.Name="moment";
        menu.Items.Add(moment);menu.Items.Add(umbrella);
        extra.Name="moment";menu.Items.Add(extra);
        extra.Click+=(s,e)=>React((string)extra.Tag);
        moment.Click+=(s,e)=>React((string)moment.Tag);
        umbrella.Click+=(s,e)=>React("umbrella");
        var social=new ToolStripMenuItem("互动"){Name="heart"};
        var keys=new[]{"pat","five","hug","praise","cheer","flower"};
        var titles=new[]{"摸摸头","击掌","抱一抱","夸一夸","打气","送一朵花"};
        for(int i=0;i<keys.Length;i++){
            string key=keys[i];
            social.DropDownItems.Add(titles[i],null,(s,e)=>React(key));
        }
        menu.Items.Add(social);
        menu.Items.Add(new ToolStripSeparator());
        var options=new ToolStripMenuItem("陪伴设置"){Name="leaf"};
        menu.Opening+=(s,e)=>{Moments();social.Enabled=lastScene!="sleep";};
        var notices=new ToolStripMenuItem("消息提醒");
        foreach(PetChat.Notice level in Enum.GetValues(typeof(PetChat.Notice))){
            var choice=new ToolStripMenuItem(new[]{"显示消息内容","仅提示新消息","免打扰"}[(int)level]);
            notices.DropDownItems.Add(choice);
            notices.DropDownOpening+=(s,e)=>choice.Checked=Chat.Level==level;
            choice.Click+=(s,e)=>{Chat.Configure(level,Passing);Remember();};
        }
        options.DropDownItems.Add(notices);
        options.DropDownItems.Add(pass);
        pass.CheckedChanged+=(s,e)=>{
            const int transparent=0x20;
            int style=GetWindowLong(Handle,-20);
            SetWindowLong(Handle,-20,Passing?style|transparent:style&~transparent);
            Chat.Configure(Chat.Level,Passing);
            if(Passing)Look(0);
        };
        options.DropDownItems.Add(eco);
        eco.Click+=(s,e)=>Remember();
#if PET_ONLY
        menu.Items.Add("预览消息气泡",null,(s,e)=>Chat.Append(true,"刚才钓上来的那条鱼，比我的水桶还长。",true));
#endif
        AutoScaleMode=AutoScaleMode.None;
        StartPosition=FormStartPosition.Manual;
        FormBorderStyle=FormBorderStyle.None;
        ShowInTaskbar=false;
        TopMost=true;
        Bounds=new Rectangle(Screen.PrimaryScreen.WorkingArea.Right-420,Screen.PrimaryScreen.WorkingArea.Bottom-224,224,224);
        options.DropDownItems.Add(walk);
        options.DropDownItems.Add(avoid);
        options.DropDownItems.Add("回到主屏",null,(s,e)=>Home());
        options.DropDownItems.Add(new ToolStripSeparator());
        menu.Items.Add(options);
        avoid.Click+=(s,e)=>Remember();
        foreground.Tick+=(s,e)=>{if(Visible || sheltered)Shelter(avoid.Checked && Covered());};
#if PET_ONLY
        activity="cycle";
        var demo=new ToolStripMenuItem("动作预览");
        string[] names={"浇水","吃饭","采矿","睡觉","赶集","打电话","照料畜牧","制作","交谈","写日记","开垦","播种","收获","采集","钓鱼","看电视"};
        for(int i=-2;i<scenes.Length;i++){
            string key=i==-2?"cycle":i==-1?null:scenes[i];
            var choice=new ToolStripMenuItem(i==-2?"自动轮播":i==-1?"自由漫游":names[i]){Checked=key==activity};
            choice.Click+=(s,e)=>{
                activity=key;
                foreach(ToolStripMenuItem item in demo.DropDownItems)item.Checked=item==choice;
            };
            demo.DropDownItems.Add(choice);
        }
        menu.Items.Add(demo);
#endif
        walk.Click+=(s,e)=>{
            LeavePair();
            walk.Checked=roam=!roam;
            elapsed=travel=0;
            if(roam){
                var area=Screen.FromControl(this).WorkingArea;
                Top=area.Bottom-Height;
                direction=Left+Width/2>area.Left+area.Width/2?-1:1;
            }
        };
        menu.Items.Insert(0,holiday);
        walk.Click+=(s,e)=>Remember();
        menu.Items.Add("暂时隐藏",null,(s,e)=>{sheltered=false;Hide();}).Name="moon";
        foreach(int width in new[]{192,224,288}){
            var item=new ToolStripMenuItem(width==192?"小巧":width==224?"标准":"放大");
            options.DropDownItems.Add(item);
            options.DropDownOpening+=(s,e)=>item.Checked=scale==width;
            item.Click+=(s,e)=>{LeavePair();scale=width;Fit();Remember();};
        }
        options.DropDownItems.Add(new ToolStripSeparator());
        options.DropDownItems.Add("恢复默认设置",null,(s,e)=>Defaults());
        menu.Items.Add(new ToolStripSeparator());
        menu.Items.Add("结束漫游",null,(s,e)=>Close()).Name="door";
        ValleyMenu.Style(menu);
        tray.Text=Text.Length>63?Text.Substring(0,63):Text;
        tray.Icon=Icon.ExtractAssociatedIcon(Application.ExecutablePath);
        tray.ContextMenuStrip=menu;
        tray.DoubleClick+=(s,e)=>Recall();
        tray.Visible=shared==null;
        clock.Tick+=(s,e)=>{
            if(!Visible || busy)return;
            if(side!=Width){Allocate();return;}
            busy=true;
            string motion=Motion();
            if(!motion.StartsWith("react:"))lastScene=motion.Split(':')[0];
            clock.Interval=dragging || time.ElapsedMilliseconds<activeUntil ? InteractionMs : eco.Checked?45:AmbientMs;
            web.CoreWebView2.PostWebMessageAsString(motion);
            lastX=Left;
        };
        Shown+=Start;
        FormClosed+=(s,e)=>foreground.Dispose();
        reclaim.Tick+=(s,e)=>{
            reclaim.Stop();
            if(Visible || web.IsDisposed)return;
            web.Dispose();
            ReleaseFrame();
            climate=null;
            busy=false;
            lastAim=0;
        };
        VisibleChanged+=(s,e)=>{
            if(Disposing || IsDisposed)return;
            clock.Enabled=Visible && Rendering;
            reclaim.Enabled=!Visible;
            if(Visible && web.IsDisposed){
                web=new WebView2();
                StartRenderer(web);
            }
        };
        FormClosed+=(s,e)=>reclaim.Dispose();
        click.Tick+=(s,e)=>{click.Stop();React(tap);};
        FormClosed+=(s,e)=>{click.Dispose();clock.Dispose();web.Dispose();ReleaseFrame();tray.Dispose();menu.Dispose();};
    }
    static readonly System.Collections.Generic.List<Companion> group=new System.Collections.Generic.List<Companion>();
    bool Blocked(Rectangle bounds,Companion ignore=null){
        foreach(var p in group)if(p!=this && p!=ignore && p.Visible && bounds.IntersectsWith(p.Bounds))return true;
        return false;
    }
    void Fit(){
        var area=Screen.FromControl(this).WorkingArea;
        int w=(int)(scale*GetDpiForWindow(Handle)/96);
        int x=Math.Max(area.Left,Math.Min(area.Right-w,Left+(Width-w)/2));
        int y=Math.Max(area.Top,Math.Min(area.Bottom-w,Bottom-w));
        var best=new Rectangle(x,y,w,w);
        if(Blocked(best)){
            double distance=double.MaxValue;
            var xs=new System.Collections.Generic.List<int>{x,area.Left,area.Right-w};
            var ys=new System.Collections.Generic.List<int>{y,area.Top,area.Bottom-w};
            foreach(var p in group)if(p!=this && p.Visible){
                xs.Add(p.Left-w-6);xs.Add(p.Right+6);
                ys.Add(p.Top-w-6);ys.Add(p.Bottom+6);
            }
            foreach(int a in xs)foreach(int b in ys){
                var candidate=new Rectangle(a,b,w,w);
                double d=Math.Pow(a-x,2)+2*Math.Pow(b-y,2);
                if(d<distance && area.Contains(candidate) && !Blocked(candidate)){best=candidate;distance=d;}
            }
        }
        Bounds=best;
    }
    void Home(){
        pairAnchor=null;
        sheltered=false;
        elapsed=travel=0;
        direction=-1;
        Show();
        var area=Screen.PrimaryScreen.WorkingArea;
        Location=new Point(area.Right-Width-180,area.Bottom-Height);
        Fit();
        Remember();
    }
    protected override void OnMouseDown(MouseEventArgs e){
        if(e.Button==MouseButtons.Right){click.Stop();menu.Show(Cursor.Position);return;}
        if(e.Button!=MouseButtons.Left)return;
        grab=e.Location;down=PointToScreen(e.Location);Capture=true;pressed=true;
        tap="pick";
        if(buffer!=null)web.CoreWebView2.PostWebMessageAsJson("{\"pick\":["+e.X+","+e.Y+","+Width+","+Height+"]}");
        var size=SystemInformation.DoubleClickSize;
        second=click.Enabled && Math.Abs(down.X-prior.X)*2<=size.Width && Math.Abs(down.Y-prior.Y)*2<=size.Height;
        click.Stop();
    }
    int strokes,lastHover,strokeDir,lastAim;
    long hoverAt;
    void Look(int x){
        if(lastAim==x || !Rendering)return;
        lastAim=x;
        web.CoreWebView2.PostWebMessageAsJson("{\"look\":"+x+"}");
    }
    protected override void OnMouseLeave(EventArgs e){
        base.OnMouseLeave(e);Look(0);strokes=0;
    }
    protected override void OnMouseMove(MouseEventArgs e){
        if(!pressed){
            Look(20*e.X/Width-10);
            long now=time.ElapsedMilliseconds;
            if(e.Y>Height*.42 || now-hoverAt>450){strokes=strokeDir=0;lastHover=e.X;}
            int dx=e.X-lastHover;
            if(Math.Abs(dx)>Width/10){
                if(strokeDir!=Math.Sign(dx) && ++strokes>=4){React("rub");strokes=0;}
                strokeDir=Math.Sign(dx);lastHover=e.X;
            }
            hoverAt=now;
        }
        if(!Capture || !pressed)return;
        var p=PointToScreen(e.Location);
        if(!dragging && Math.Abs(p.X-down.X)+Math.Abs(p.Y-down.Y)<5)return;
        if(!dragging)lastX=Left;
        pairAnchor=null;
        walk.Checked=roam=false;
        dragging=true;
        clock.Interval=InteractionMs;
        Location=new Point(p.X-grab.X,p.Y-grab.Y);
    }
    protected override void OnMouseUp(MouseEventArgs e){
        if(e.Button!=MouseButtons.Left)return;
        if(!pressed)return;
        bool tapped=!dragging;
        pressed=dragging=false;Capture=false;Fit();
        activeUntil=time.ElapsedMilliseconds+1500;
        clock.Interval=InteractionMs;
        if(!tapped){Remember();return;}
        if(ReturnRequested==null){React(tap);return;}
        if(second){ReturnRequested();return;}
        prior=down;
        click.Start();
    }
    protected override void OnMouseCaptureChanged(EventArgs e){
        if(!Capture)pressed=dragging=false;
    }
#if SMOKE
    public string BenchmarkScene;
    public void Benchmark(bool saving){BenchmarkScene="idle";eco.Checked=saving;}
    public void CheckMenu(string profile){
        lastScene="fish";
        menu.Show(Location);
        var options=(ToolStripMenuItem)menu.Items["leaf"];
        options.ShowDropDown();
        var list=options.DropDown;
        using(var b=new Bitmap(list.Width,list.Height)){
            list.DrawToBitmap(b,new Rectangle(Point.Empty,b.Size));
            b.Save(Path.Combine(profile,"settings.png"));
        }
        options.HideDropDown();
        using(var b=new Bitmap(menu.Width,menu.Height)){
            menu.DrawToBitmap(b,new Rectangle(Point.Empty,b.Size));
            b.Save(Path.Combine(profile,"menu.png"));
        }
        menu.Close();
        ((ToolStripMenuItem)menu.Items["heart"]).DropDownItems[5].PerformClick();
        if(gesture!="flower")throw new Exception("Menu gesture failed");
    }
    public void CheckLayout(){
        var initial=Bounds;
        pass.PerformClick();
        if((GetWindowLong(Handle,-20)&32)==0)throw new Exception("Mouse passthrough failed");
        Recall();
        if((GetWindowLong(Handle,-20)&32)!=0)throw new Exception("Mouse recovery failed");
        Bounds=initial;
        eco.PerformClick();
        Chat.Configure(PetChat.Notice.Private,false);
        scale=192;walk.Checked=roam=false;
        Left-=50;Fit();
        var expected=Bounds;
        Remember();
        scale=224;Bounds=initial;roam=true;
        eco.Checked=false;Chat.Configure(PetChat.Notice.Preview,false);
        RestoreLayout();
        if(!eco.Checked || Chat.Level!=PetChat.Notice.Private)throw new Exception("Preferences lost");
        if(Bounds!=expected || scale!=192 || roam)throw new Exception("Layout restore failed");
        Shelter(true);
        if(Visible || CanRotate)throw new Exception("Fullscreen hide failed");
        Shelter(false);
        if(!Visible || Bounds!=expected)throw new Exception("Fullscreen restore failed");
        Hide();Shelter(false);
        if(Visible)throw new Exception("Manual hide lost");
        Show();
        foreach(var screen in Screen.AllScreens){
            var area=screen.WorkingArea;
            Location=new Point(area.Left+30,area.Top+30);
            Fit();
            var pinned=Bounds;
            Remember();
            Bounds=initial;
            RestoreLayout();
            if(!area.Contains(Bounds) || Bounds!=pinned)throw new Exception("Monitor restore failed "+screen.DeviceName);
        }
        Defaults();
        if(eco.Checked || !roam || scale!=224 || Chat.Level!=PetChat.Notice.Preview)throw new Exception("Reset failed");
        Bounds=initial;Remember();
    }
    public void CheckPairMotion(Companion other){
        Partner(other.ResidentId,true);
        other.Partner(ResidentId,false);
        var start=Bounds;
        var end=other.Bounds;
        if(Together("phone")!="phone:out" || other.Together("phone")!="phone:in" ||
           Bounds!=start || other.Bounds!=end)throw new Exception("Phone moved residents");
        for(int i=0;i<100;i++){Together("talk");other.Together("talk");}
        if(!Together("talk").StartsWith("talk:") || Bounds.IntersectsWith(other.Bounds))
            throw new Exception("Failed to join courtyard");
        TestClick(true);
        start=Bounds;end=other.Bounds;
        foreach(string mode in new[]{"talk","fish"}){
            for(int i=0;i<100;i++){Together(mode);other.Together(mode);}
            if(!Together(mode).StartsWith(mode+":") || Bounds.IntersectsWith(other.Bounds))
                throw new Exception("Pinned pair did not join");
            Remember();
            Together("phone");other.Together("phone");
            if(Bounds!=start)throw new Exception("Drag pin lost");
            RestoreLayout();
            if(Bounds!=start || roam)throw new Exception("Temporary position persisted");
        }
        var area=Screen.FromControl(this).WorkingArea;
        Location=area.Location;
        other.Location=new Point(area.Right-other.Width,area.Bottom-other.Height);
        start=Bounds;end=other.Bounds;
        Together("talk");other.Together("talk");Together("talk");
        if(Bounds!=start || other.Bounds!=end)throw new Exception("Distant pair moved");
        walk.PerformClick();
        Partner(null,false);other.Partner(null,false);
    }
    public void TestClick(bool move){
        var e=new MouseEventArgs(MouseButtons.Left,1,70,70,0);
        OnMouseDown(e);
        if(move)OnMouseMove(new MouseEventArgs(MouseButtons.Left,1,90,70,0));
        OnMouseUp(e);
    }
#endif
    void Start(object sender,EventArgs args){
        elapsed=group.Count*.47;
        group.Add(this);
        FormClosed+=(s,e)=>group.Remove(this);
        RestoreLayout();
        Fit();
        foreground.Start();
        StartRenderer(web);
    }
    async void StartRenderer(WebView2 renderer){
        try {
            var dir=Application.StartupPath;
            var env=shared ?? await CoreWebView2Environment.CreateAsync(null,Path.Combine(dir,"profile"));
            if(renderer.IsDisposed)return;
            await renderer.EnsureCoreWebView2Async(env);
            if(renderer.IsDisposed)return;
            var core=renderer.CoreWebView2;
            core.SetVirtualHostNameToFolderMapping("companion.invalid",Path.Combine(dir,"web"),CoreWebView2HostResourceAccessKind.Deny);
            core.WebMessageReceived+=(s,e)=>{
                if(renderer.IsDisposed)return;
                var msg=e.TryGetWebMessageAsString();
                if(msg=="hit:pat" || msg=="hit:touch"){
                    if(Interacted!=null)Interacted(msg.Substring(4));
                    return;
                }
                if(msg=="ready"){Allocate();return;}
                if(msg!="frame" && msg!="mapped"){Fail(msg);return;}
                busy=false;
                if(msg=="mapped"){clock.Enabled=Visible;return;}
                if(Visible && Width==side) Present();
            };
            if(appearance!=null)
                await core.AddScriptToExecuteOnDocumentCreatedAsync("window.valleyAppearance="+appearance+";");
#if PET_ONLY
            if(previewDragon)await core.AddScriptToExecuteOnDocumentCreatedAsync("window.previewDragon=true;");
#endif
            if(renderer.IsDisposed)return;
            core.Navigate("https://companion.invalid/index.html");
        } catch(Exception ex){if(!IsDisposed && !renderer.IsDisposed)Fail(ex.Message);}
    }
    void Fail(string message){
        File.WriteAllText(Path.Combine(Application.StartupPath,"error.log"),message);
        MessageBox.Show(message,Text);Close();
    }
    void ReleaseFrame(){
        if(dc!=IntPtr.Zero){
            SelectObject(dc,prev);
            DeleteObject(bmp);
            DeleteDC(dc);
            dc=IntPtr.Zero;
        }
        if(buffer!=null){buffer.Dispose();buffer=null;}
    }
    // Only remap after the previous frame has been acknowledged.
    void Allocate(){
        busy=true;
        ReleaseFrame();
        side=Width;
        var core=web.CoreWebView2;
        buffer=core.Environment.CreateSharedBuffer((ulong)side*(ulong)side*4);
        dc=CreateCompatibleDC(IntPtr.Zero);
        IntPtr bits;
        // Positive height: bottom-up scan lines, matching WebGL readPixels.
        bmp=CreateDIBSection(dc,new[]{40,side,side,0x200001,0,0,0,0,0,0,0},0,out bits,buffer.FileMappingHandle,0);
        if(bmp==IntPtr.Zero){Fail("无法创建桌宠共享画布");return;}
        prev=SelectObject(dc,bmp);
        core.PostSharedBufferToScript(buffer,CoreWebView2SharedBufferAccess.ReadWrite,side.ToString());
    }
    void Present(){
        var pos=Location;var size=Size;var origin=Point.Empty;
        int blend=0x01ff0000;
        if(UpdateLayeredWindow(Handle,IntPtr.Zero,ref pos,ref size,dc,ref origin,0,ref blend,2))
            SetProp(Handle,"ValleyFrames",(IntPtr)(++frames));
    }
}

sealed class ValleyMenu : ToolStripProfessionalRenderer {
    static readonly Color wood=Color.FromArgb(124,86,52), ink=Color.FromArgb(56,37,21);
    public static void Style(ToolStrip strip){
        strip.Padding=new Padding(3,6,3,6);
        foreach(ToolStripItem row in strip.Items){
            if(row is ToolStripSeparator)continue;
            row.Padding=new Padding(6,5,16,5);
            var item=row as ToolStripMenuItem;
            if(item!=null && item.HasDropDownItems){
                item.DropDown.Renderer=strip.Renderer;
                item.DropDown.Font=strip.Font;
                Style(item.DropDown);
            }
        }
    }
    protected override void OnRenderToolStripBackground(ToolStripRenderEventArgs e){
        e.Graphics.Clear(Color.FromArgb(255,247,226));
    }
    protected override void OnRenderToolStripBorder(ToolStripRenderEventArgs e){
        var s=e.ToolStrip.Size;
        using(var pen=new Pen(wood,2))e.Graphics.DrawRectangle(pen,1,1,s.Width-2,s.Height-2);
        e.Graphics.DrawRectangle(Pens.BurlyWood,3,3,s.Width-7,s.Height-7);
    }
    protected override void OnRenderImageMargin(ToolStripRenderEventArgs e){}
    protected override void OnRenderSeparator(ToolStripSeparatorRenderEventArgs e){
        e.Graphics.DrawLine(Pens.BurlyWood,10,3,e.Item.Width-11,3);
    }
    protected override void OnRenderArrow(ToolStripArrowRenderEventArgs e){
        e.ArrowColor=wood;base.OnRenderArrow(e);
    }
    protected override void OnRenderItemText(ToolStripItemTextRenderEventArgs e){
        e.TextColor=!e.Item.Enabled?Color.Peru:e.Item.Name=="door"?Color.Sienna:ink;
        base.OnRenderItemText(e);
    }
    protected override void OnRenderItemCheck(ToolStripItemImageRenderEventArgs e){
        int y=e.Item.Height/2;
        using(var pen=new Pen(Color.OliveDrab,3))
            e.Graphics.DrawLines(pen,new[]{new Point(9,y),new Point(14,y+4),new Point(21,y-5)});
    }
    protected override void OnRenderMenuItemBackground(ToolStripItemRenderEventArgs e){
        var row=e.Item;
        if(row.Selected && row.Enabled)
            using(var b=new SolidBrush(Color.FromArgb(250,222,159)))e.Graphics.FillRectangle(b,5,0,row.Width-10,row.Height);
        string art;Color color;
        switch(row.Name){
            case "chat":art="0111110/1111111/1000001/1111111/1111111/0111000/0100000";color=Color.SteelBlue;break;
            case "heart":art="0110110/1111111/1111111/0111110/0011100/0001000";color=Color.IndianRed;break;
            case "moon":art="0011100/0110000/1110000/1110000/1111001/0111110/0011100";color=Color.DarkGoldenrod;break;
            case "leaf":art="0000111/0001111/1101110/1111000/0111000/0001000/0001000";color=Color.OliveDrab;break;
            case "door":art="0001000/0011100/0111110/1111111/0110110/0110110/0110110";color=Color.Sienna;break;
            case "moment":art="0001000/0001000/0011100/1111111/0011100/0001000/0001000";color=Color.DarkGoldenrod;break;
            default:return;
        }
        int y=row.Height/2-7;
        using(var b=new SolidBrush(color))foreach(var line in art.Split('/')){
            for(int x=0;x<line.Length;x++)if(line[x]=='1')e.Graphics.FillRectangle(b,10+x*2,y,2,2);
            y+=2;
        }
    }
}
