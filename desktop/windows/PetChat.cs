using System;
using System.Drawing;
using System.Windows.Forms;
using System.Threading.Tasks;
using System.Collections.Generic;

sealed class PetChat {
    sealed class Bubble:Form {
        protected override bool ShowWithoutActivation {get{return true;}}
        protected override CreateParams CreateParams {
            get{var p=base.CreateParams;p.ExStyle|=0x08000080;return p;}
        }
    }
    readonly Form pet;
    readonly Bubble bubble=new Bubble();
    readonly Form panel=new Form();
    readonly Label preview=new Label(),status=new Label();
    Label bubbleHead;
    bool bubbleAside;
    Font normalPreviewFont, asidePreviewFont;
    readonly RichTextBox log=new RichTextBox();
    readonly TextBox draft=new TextBox();
    readonly Button send=new Button();
    readonly Timer fade=new Timer();
    readonly string name;
    readonly Queue<string> recent=new Queue<string>();
    static readonly List<PetChat> active=new List<PetChat>();
    internal enum Notice { Preview, Private, Silent }
    public Notice Level {get;private set;}
    bool passing;
    public bool Occupied {get{return panel.Visible || bubble.Visible || draft.TextLength>0 || draft.ReadOnly;}}
    public Func<string,Task<string>> Send;
    static readonly Color ink=Color.FromArgb(41,66,73),green=Color.FromArgb(32,111,97);
    static readonly Color asideInk=Color.FromArgb(72,68,108),asideAccent=Color.FromArgb(106,96,162),asideHeadBg=Color.FromArgb(234,232,248),asideBodyBg=Color.FromArgb(249,248,255);
    static readonly Color talkHeadBg=Color.FromArgb(222,240,223),talkBodyBg=Color.FromArgb(255,252,242);
    static Label Header(Form f,string text){
        var title=new Label{Text=text,UseMnemonic=false,ForeColor=green,BackColor=Color.FromArgb(222,240,223),
            Font=new Font(f.Font,FontStyle.Bold),TextAlign=ContentAlignment.MiddleLeft,Padding=new Padding(12,0,0,0)};
        title.SetBounds(0,0,f.ClientSize.Width,34);
        f.Controls.Add(title);
        return title;
    }
    public PetChat(Form owner,string resident){
        pet=owner;name=resident;
        active.Add(this);
        foreach(var f in new Form[]{bubble,panel}){
            f.Font=new Font("Microsoft YaHei UI",10);
            f.ShowInTaskbar=false;f.TopMost=true;f.StartPosition=FormStartPosition.Manual;
            f.BackColor=talkBodyBg;f.ForeColor=ink;
            f.FormBorderStyle=FormBorderStyle.None;
            f.Paint+=(s,e)=>{
                bool isAside=(f==bubble && bubbleAside);
                ControlPaint.DrawBorder(e.Graphics,f.ClientRectangle,isAside?asideAccent:green,isAside?ButtonBorderStyle.Dashed:ButtonBorderStyle.Solid);
            };
        }
        normalPreviewFont=new Font(bubble.Font,FontStyle.Regular);
        asidePreviewFont=new Font(bubble.Font,FontStyle.Italic);
        bubble.ClientSize=new Size(278,104);
        bubbleHead=Header(bubble,name+"   ·   新消息");
        preview.SetBounds(12,40,254,56);preview.AutoEllipsis=true;preview.UseMnemonic=false;
        bubble.Controls.Add(preview);
        foreach(var c in new Control[]{bubble,preview,bubbleHead}){c.Cursor=Cursors.Hand;c.Click+=(s,e)=>Open();}
        fade.Tick+=(s,e)=>{
            if(bubble.Opacity<.15){Dismiss();return;}
            fade.Interval=40;bubble.Opacity-=.1;
        };
        panel.ClientSize=new Size(346,334);
        Header(panel,name+"   ·   山谷来信").Width=312;
        var close=new Button{Text="×",FlatStyle=FlatStyle.Flat,ForeColor=green,BackColor=Color.FromArgb(222,240,223),AccessibleName="关闭"};
        close.FlatAppearance.BorderSize=0;close.SetBounds(312,0,34,34);
        close.Click+=(s,e)=>panel.Hide();
        panel.CancelButton=close;
        panel.FormClosing+=(s,e)=>{if(e.CloseReason==CloseReason.UserClosing){e.Cancel=true;panel.Hide();}};
        log.SetBounds(14,45,318,175);log.ReadOnly=true;log.BorderStyle=BorderStyle.None;
        log.BackColor=panel.BackColor;log.ForeColor=ink;log.DetectUrls=false;
        draft.Multiline=true;draft.MaxLength=4000;draft.SetBounds(14,229,318,51);
        draft.ScrollBars=ScrollBars.Vertical;draft.AccessibleName="给"+name+"的消息";
        send.SetBounds(254,290,78,33);send.Text="发送";send.BackColor=green;send.ForeColor=Color.White;
        send.FlatStyle=FlatStyle.Flat;send.FlatAppearance.BorderSize=0;
        status.SetBounds(12,289,240,38);status.Font=new Font(panel.Font.FontFamily,9);
        status.TextAlign=ContentAlignment.MiddleLeft;
        panel.Controls.AddRange(new Control[]{close,log,draft,status,send});close.BringToFront();
        send.Click+=async(s,e)=>await Submit();
        draft.KeyDown+=(s,e)=>{if(e.Control && e.KeyCode==Keys.Enter){e.SuppressKeyPress=true;send.PerformClick();}};
        owner.LocationChanged+=(s,e)=>{if(bubble.Visible)Place(bubble);};
        owner.VisibleChanged+=(s,e)=>{if(!pet.Visible){Dismiss();panel.Hide();}};
        owner.FormClosed+=(s,e)=>{active.Remove(this);fade.Dispose();bubble.Dispose();panel.Dispose();};
    }
    void Place(Form f){
        var a=Screen.FromControl(pet).WorkingArea;
        int y=pet.Top-f.Height+6;
        if(y<a.Top)y=pet.Bottom;
        f.Location=new Point(Math.Max(a.Left,Math.Min(a.Right-f.Width,pet.Left+(pet.Width-f.Width)/2)),
            Math.Max(a.Top,Math.Min(a.Bottom-f.Height,y)));
        var origin=f.Bounds;
        for(int row=0;row<=a.Height/f.Height;row++){
            foreach(int sign in new[]{-1,1}){
                var target=origin;
                target.Offset(0,sign*row*(f.Height+5));
                if(!a.Contains(target))continue;
                if(active.Exists(p=>p!=this && ((p.bubble.Visible && p.bubble.Bounds.IntersectsWith(target)) ||
                    (p.panel.Visible && p.panel.Bounds.IntersectsWith(target)))))continue;
                f.Location=target.Location;
                return;
            }
        }
    }
    void Dismiss(){fade.Stop();bubble.Hide();}
    public void Configure(Notice level,bool pass){
        Level=level;passing=pass;
        Dismiss();
        if(pass)panel.Hide();
    }
    public void Append(bool incoming,string text,bool notify,bool aside=false){
        recent.Enqueue((incoming?(aside?"["+name+"·心声]":name):"我")+"  "+text);
        while(recent.Count>12)recent.Dequeue();
        if(panel.Visible){RefreshLog();return;}
        if(!incoming || !notify || passing || Level==Notice.Silent || !pet.Visible)return;
        bubbleAside=aside;
        bubble.BackColor=aside?asideBodyBg:talkBodyBg;
        bubbleHead.BackColor=aside?asideHeadBg:talkHeadBg;
        bubbleHead.ForeColor=aside?asideAccent:green;
        bubbleHead.Text=aside?"💭 "+name+"   ·   心声":name+"   ·   新消息";
        preview.ForeColor=aside?asideInk:ink;
        preview.Font=aside?asidePreviewFont:normalPreviewFont;
        preview.Text=Level==Notice.Private?(aside?"有一段新的心声，点击查看。":"收到一条消息，点击查看。"):text;
        bubble.Invalidate();
        fade.Stop();fade.Interval=8000;
        bubble.Opacity=1;Place(bubble);
        if(!bubble.Visible)bubble.Show();
        fade.Start();
    }
    void RefreshLog(){
        log.Text=String.Join("\r\n\r\n",recent.ToArray());
        log.SelectionStart=log.TextLength;log.ScrollToCaret();
    }
    public void Open(){
        Dismiss();
        if(!panel.Visible){
            Place(panel);RefreshLog();
            status.Text=Send==null?"样机预览，消息不会发出":"沿用游戏内的模型与计费设置";
            send.Enabled=Send!=null && !draft.ReadOnly;
            panel.Show();
        }
        panel.Activate();draft.Focus();
    }
    async Task Submit(){
        string text=draft.Text.Trim();
        if(Send==null || draft.ReadOnly || text.Length==0)return;
        draft.ReadOnly=true;send.Enabled=false;status.Text="发送中…";
        string error;
        try{error=await Send(text);}
        catch(Exception){error="未确认送达，请先查看聊天记录";}
        if(panel.IsDisposed)return;
        if(error==null)draft.Clear();
        status.Text=error??"已发送";
        draft.ReadOnly=false;send.Enabled=true;
        if(panel.Visible)draft.Focus();
    }
#if SMOKE
    public void CheckPair(PetChat other){
        Configure(Notice.Private,false);
        Append(true,"私密内容",true);
        if(!bubble.Visible || preview.Text.Contains("私密内容"))throw new Exception("Private preview failed");
        Configure(Notice.Silent,false);
        Append(true,"静音消息",true);
        if(bubble.Visible || !String.Join(" ",recent.ToArray()).Contains("静音消息"))throw new Exception("Silent notification failed");
        Configure(Notice.Preview,false);
        Append(true,"第一位",true);
        other.Append(true,"第二位",true);
        if(!bubble.Visible || !other.bubble.Visible || bubble.Bounds.IntersectsWith(other.bubble.Bounds))
            throw new Exception("Overlapping messages");
    }
    public bool ReceivedTest{get{return String.Join(" ",recent.ToArray()).Contains("下午好，今天过得怎么样？");}}
    public async Task Check(string profile){
        Append(true,"刚才钓上来的那条鱼，比我的水桶还长。",true);
        Capture(bubble,profile,"bubble");
        Open();
        draft.Text="下午好，今天过得怎么样？";
        if(!log.Text.Contains("水桶") || !panel.CancelButton.Equals(panel.GetChildAtPoint(new Point(328,16))))
            throw new Exception("Missing message or close control");
        Capture(panel,profile,"reply");
        await Submit();
        if(draft.TextLength!=0)throw new Exception("Chat send failed: "+status.Text);
        await Task.Delay(1900);
        if(!log.Text.Contains("下午好"))throw new Exception("Missing chat echo");
        panel.Hide();
    }
    static void Capture(Form f,string dir,string file){
        using(var b=new Bitmap(f.Width,f.Height)){
            f.DrawToBitmap(b,f.ClientRectangle);
            b.Save(System.IO.Path.Combine(dir,file+".png"));
        }
    }
#endif
}
