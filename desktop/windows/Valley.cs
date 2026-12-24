using System;
using System.Diagnostics;
using System.Drawing;
using System.IO;
using System.Threading;
using System.Threading.Tasks;
using System.Windows.Forms;
using System.Net.Http;
using System.Net.Http.Headers;
using System.Collections.Generic;
using System.Web.Script.Serialization;
using Microsoft.Web.WebView2.Core;
using Microsoft.Web.WebView2.WinForms;

sealed partial class Valley : Form
{
    WebView2 view = new WebView2 { Dock = DockStyle.Fill, Visible = false };
    readonly Splash splash = new Splash();
    readonly TaskCompletionSource<bool> painted = new TaskCompletionSource<bool>();
    string profile = Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.ApplicationData), "LaramieValley");
    readonly string token = Guid.NewGuid().ToString("N");
    readonly TaskCompletionSource<int> ready = new TaskCompletionSource<int>();
    readonly HttpClient api = new HttpClient { Timeout = TimeSpan.FromSeconds(2) };
    Process engine;
    NotifyIcon tray;
    ContextMenuStrip trayMenu;
    readonly Dictionary<string,Companion> companions=new Dictionary<string,Companion>();
    readonly Random shuffle=new Random();
    System.Windows.Forms.Timer rotation;
    Companion visitor;
    bool rotating;
    void StopRotation(){
        if(rotation!=null)rotation.Dispose();
        rotation=null;visitor=null;
    }
    async Task StartRotation(string session,int minutes){
        StopRotation();
        var timer=rotation=new System.Windows.Forms.Timer{Interval=minutes*60000};
        timer.Tick+=async(s,e)=>await Rotate(session,timer);
        timer.Start();
        await Rotate(session,timer);
    }
    async Task Rotate(string session,System.Windows.Forms.Timer timer){
        if(rotating || timer!=rotation || (visitor!=null && !visitor.CanRotate))return;
        rotating=true;
        try{
            var data=await GetJson("api/bots?view=companion");
            if(timer!=rotation || restoring || closing || ended)return;
            if((string)data["session"]!=session){StopRotation();return;}
            if(visitor!=null && !visitor.CanRotate)return;
            var pool=new List<IDictionary<string,object>>();
            foreach(IDictionary<string,object> bot in (object[])data["bots"]){
                var look=bot["appearance"] as IDictionary<string,object>;
                string key=(string)bot["id"];
                if(look!=null && (!look.ContainsKey("body") || (string)look["body"]=="human") &&
                   !companions.ContainsKey(key) && !inviting.Contains(key))pool.Add(bot);
            }
            if(pool.Count==0)return;
            var next=pool[shuffle.Next(pool.Count)];
            string id=(string)next["id"];
            var old=visitor;
            await Invite((string)next["name"],new JavaScriptSerializer().Serialize(next["appearance"]),
                "api/bots?view=companion&botId="+Uri.EscapeDataString(id),session,id,(string)data["slot"],timer);
            if(timer==rotation && visitor!=old && old!=null)old.Close();
        }catch(Exception ex){LogEvent("companion rotation "+ex.GetType().Name);}
        finally{rotating=false;}
    }
    void CloseResidents(){
        StopRotation();
        foreach(var pet in new List<Companion>(companions.Values))pet.Close();
    }
#if SMOKE
    bool located;
#endif
    readonly ToolStripMenuItem residents=new ToolStripMenuItem("桌面陪伴");
    async Task LoadResidents(){
        residents.DropDownItems.Clear();
        residents.Enabled=false;
        if(ended || closing || restoring)return;
        if(companions.Count>0){
            residents.DropDownItems.Add("全部找回",null,(s,e)=>{foreach(var p in companions.Values)p.Recall();});
            residents.DropDownItems.Add("全部结束陪伴",null,(s,e)=>CloseResidents());
            residents.DropDownItems.Add(new ToolStripSeparator());
        }
        try{
            var data=await GetJson("api/bots?view=companion");
            if(ended || closing || restoring)return;
            foreach(IDictionary<string,object> bot in (object[])data["bots"]){
                var look=bot["appearance"] as IDictionary<string,object>;
                if(look==null || (look.ContainsKey("body") && (string)look["body"]!="human"))continue;
                var name=(string)bot["name"];
                var json=new JavaScriptSerializer().Serialize(look);
                var path="api/bots?view=companion&botId="+Uri.EscapeDataString((string)bot["id"]);
                string id=(string)bot["id"],label=name.Replace("&","&&");
                Companion current;
                if(companions.TryGetValue(id,out current)){
                    var item=new ToolStripMenuItem(label){Checked=true};
                    if(current.Passing)item.DropDownItems.Add("恢复鼠标互动",null,(s,e)=>{if(!current.IsDisposed)current.EnableMouse();});
                    item.DropDownItems.Add("找回",null,(s,e)=>{if(!current.IsDisposed)current.Recall();});
                    item.DropDownItems.Add("结束陪伴",null,(s,e)=>{if(!current.IsDisposed)current.Close();});
                    residents.DropDownItems.Add(item);
                }else residents.DropDownItems.Add("邀请 "+label,null,async(s,e)=>{
                    await Invite(name,json,path,(string)data["session"],id,(string)data["slot"]);
                });
            }
            if(residents.DropDownItems.Count>0){
                var cycle=new ToolStripMenuItem("随机轮换"){Checked=rotation!=null};
                cycle.DropDownItems.Add(new ToolStripMenuItem("关闭",null,(s,e)=>StopRotation()){Checked=rotation==null});
                foreach(int minutes in new[]{5,15,30}){
                    var choice=new ToolStripMenuItem("每 "+minutes+" 分钟"){Checked=rotation!=null && rotation.Interval==minutes*60000};
                    choice.Click+=async(s,e)=>{
                        if(rotation==null)await StartRotation((string)data["session"],minutes);
                        else rotation.Interval=minutes*60000;
                    };
                    cycle.DropDownItems.Add(choice);
                }
                residents.DropDownItems.Add(cycle);
            }
        }catch(Exception ex){LogEvent("companion roster "+ex.GetType().Name);}
        residents.Enabled=residents.DropDownItems.Count>0;
    }
    async Task EnterCompanionAsync(string targetBotId){
        if(ended || closing || restoring)return;
        try{
            var data=await GetJson("api/bots?view=companion");
            if(ended || closing || restoring)return;
            IDictionary<string,object> chosen=null;
            foreach(IDictionary<string,object> bot in (object[])data["bots"]){
                var look=bot["appearance"] as IDictionary<string,object>;
                if(look==null || (look.ContainsKey("body") && (string)look["body"]!="human"))continue;
                if(chosen==null || (!String.IsNullOrEmpty(targetBotId) && (string)bot["id"]==targetBotId)){
                    chosen=bot;
                    if(!String.IsNullOrEmpty(targetBotId) && (string)bot["id"]==targetBotId)break;
                }
            }
            if(chosen==null)return;
            var name=(string)chosen["name"];
            var json=new JavaScriptSerializer().Serialize(chosen["appearance"]);
            var id=(string)chosen["id"];
            var path="api/bots?view=companion&botId="+Uri.EscapeDataString(id);
            await Invite(name,json,path,(string)data["session"],id,(string)data["slot"]);
        }catch(Exception ex){Error("无法开启桌面陪伴："+ex.Message);}
    }
    readonly HashSet<string> inviting=new HashSet<string>();
    async Task Invite(string name,string json,string path,string session,string botId,string slot,System.Windows.Forms.Timer cycle=null){
        if(companions.ContainsKey(botId)|| restoring || closing || ended || !inviting.Add(botId))return;
        try{
            CoreWebView2Environment env=null;
            foreach(var existing in companions.Values){env=existing.Runtime;break;}
            if(env==null)env=await CoreWebView2Environment.CreateAsync(null,Path.Combine(profile,"WebView"));
            if(restoring || closing || ended)return;
            if(cycle!=null && cycle!=rotation)return;
            var key=BitConverter.ToString(System.Text.Encoding.UTF8.GetBytes(slot+"\0"+botId)).Replace("-","");
            var pet=new Companion(env,name,json,Path.Combine(profile,"pet-"+key+".bin"));
            pet.ResidentId=botId;
            if(cycle!=null)visitor=pet;
            companions.Add(botId,pet);
            long cursor=-1;
            pet.Interacted+=async gesture=>{
                if(pet.IsDisposed || restoring || closing || ended)return;
                try{
                    var payload=new JavaScriptSerializer().Serialize(new{session,botId,key=gesture});
                    using(var content=new StringContent(payload,System.Text.Encoding.UTF8,"application/json"))
                    using(var response=await api.PostAsync(origin+"api/companion/moment",content)){
                        if(!response.IsSuccessStatusCode)LogEvent("companion moment "+response.StatusCode);
                    }
                }catch(Exception ex){LogEvent("companion moment "+ex.GetType().Name);}
            };
            pet.Chat.Send=async text=>{
                if(pet.IsDisposed || restoring || closing || ended)return "陪伴已结束";
                var body=new JavaScriptSerializer().Serialize(new{botId,text,source="web",companionSession=session});
                using(var content=new StringContent(body,System.Text.Encoding.UTF8,"application/json"))
                using(var res=await api.PostAsync(origin+"api/chat",content)){
                    if((int)res.StatusCode==409)return "存档已切换，未发送";
                    return res.IsSuccessStatusCode?null:"未发送，请检查游戏连接";
                }
            };
            pet.ReturnRequested+=async()=>{
                if(pet.IsDisposed || restoring || closing || ended)return;
                if(hiddenToTray)await RestorePage();
                else{Show();if(WindowState==FormWindowState.Minimized)WindowState=FormWindowState.Normal;Activate();}
                if(hiddenToTray || closing || ended)return;
                try{
                    var snap=await GetJson(path);
                    if(session!=(string)snap["session"] || snap["appearance"]==null || hiddenToTray || closing || ended)return;
                    var id=new JavaScriptSerializer().Serialize(snap["id"]);
                    var result=await view.CoreWebView2.ExecuteScriptAsync("!window.dispatchEvent(new CustomEvent('valley:locate',{cancelable:true,detail:"+id+"}))");
#if SMOKE
                    located=result=="true";
#endif
                }catch(Exception ex){LogEvent("companion locate "+ex.GetType().Name);}
            };
            var sync=new System.Windows.Forms.Timer{Interval=850};
            bool pending=false;
            sync.Tick+=async(s,e)=>{
                if(pending || !pet.Visible || !pet.Rendering || pet.Frames==0)return;
                pending=true;
                try{
#if SMOKE
                    if(pet==offlinePet)throw new IOException("Simulated disconnect");
#endif
                    var snap=await GetJson(path+"&chatAfter="+cursor);
                    if(pet.IsDisposed || !pet.Visible)return;
                    var look=snap["appearance"] as IDictionary<string,object>;
                    if(session!=(string)snap["session"] || look==null || (look.ContainsKey("body") && (string)look["body"]!="human")){
                        pet.Close();
                        return;
                    }
                    var serializer=new JavaScriptSerializer();
                    var climate=(IDictionary<string,object>)snap["climate"];
                    pet.Sync((string)snap["activity"],serializer.Serialize(look),serializer.Serialize(climate),(string)climate["festival"]);
                    pet.Partner((string)snap["peer"],(bool)snap["speaking"]);
                    foreach(IDictionary<string,object> msg in (object[])snap["messages"]){
                        var role=(string)msg["role"];
                        pet.Chat.Append(role=="bot" || role=="aside",(string)msg["text"],cursor>=0,role=="aside");
                    }
                    cursor=Convert.ToInt64(snap["cursor"]);
                }catch(Exception ex){
                    if(!pet.IsDisposed){pet.Sync(null,null);pet.Partner(null,false);}
                    LogEvent("companion sync "+ex.GetType().Name);
                }finally{pending=false;}
            };
            pet.VisibleChanged+=(s,e)=>{sync.Enabled=pet.Visible;if(!pet.Visible)pet.Sync(null,null);};
            pet.FormClosed+=(s,e)=>{sync.Dispose();companions.Remove(botId);if(visitor==pet)StopRotation();};
            pet.Show();
        }catch(Exception ex){Error("无法开启桌面陪伴："+ex.Message);}
        finally{inviting.Remove(botId);}
    }
    ToolStripMenuItem trayStatus, trayPause, trayUsage;
    System.Windows.Forms.Timer trayTimer;
    string origin;
    string closePreference = "ask";
    bool closing, ended, hiddenToTray, directExit;
    bool checkingClose, toggling, loadingUsage, pauseAction;
    int refreshId;
    ToolStripMenuItem askAgain;
    const string StatusPath = "api/state?view=tray";
    const string Title = "拉拉米山谷 · LLM Valley";

    [System.Runtime.InteropServices.DllImport("user32.dll")]
    static extern bool SetProcessDPIAware();

    [STAThread]
    static void Main()
    {
        bool first;
        using (var mutex = new Mutex(true, @"Local\LaramieValley.Windows", out first)) {
            if (!first) { MessageBox.Show("游戏已在运行。双击系统托盘中的山谷图标即可返回。", Title); return; }
            SetProcessDPIAware();
            Application.EnableVisualStyles();
            Application.Run(new Valley());
        }
    }

    Valley()
    {
        Text = Title;
        BackColor = Color.FromArgb(67, 42, 24);
        StartPosition = FormStartPosition.CenterScreen;
        var area = Screen.PrimaryScreen.WorkingArea;
        Size = new Size(Math.Min(1440, area.Width), Math.Min(900, area.Height));
        MinimumSize = new Size(720, 480);
        SetupFrame();
        Controls.Add(view);
        Controls.Add(splash);
        view.BringToFront();
        splash.BringToFront();
        Shown += Start;
    }

    protected override void OnLoad(EventArgs e)
    {
        base.OnLoad(e);
#if SMOKE
        InitSmoke();
#endif
        RestorePlacement();
#if SMOKE
        var initialBounds = Bounds;
        var initialState = WindowState;
        EventHandler check = (s, args) => {
            if (Bounds != initialBounds || WindowState != initialState)
                startupMoved = true;
        };
        LocationChanged += check;
        SizeChanged += check;
#endif
    }

    async void Start(object sender, EventArgs e)
    {
        try {
            Directory.CreateDirectory(profile);
            if (!CheckRuntime()) { Close(); return; }
            BackupOnUpgrade();
            api.DefaultRequestHeaders.Authorization = new AuthenticationHeaderValue("Bearer", token);
            string preference = Path.Combine(profile, "close-choice.txt");
            try {
                if (File.Exists(preference)) {
                    var stored = File.ReadAllText(preference).Trim();
                    if (stored=="exit" || stored=="background") closePreference=stored;
                }
            } catch (IOException) { } catch (UnauthorizedAccessException) { }
#if SMOKE
            CaptureWindow("startup", null);
#endif
            var root = Path.Combine(AppDomain.CurrentDomain.BaseDirectory, "game");
            var info = new ProcessStartInfo(Path.Combine(root, "node.exe"), "src/desktop.ts") {
                UseShellExecute = false, CreateNoWindow = true, WorkingDirectory = root,
                StandardOutputEncoding = System.Text.Encoding.UTF8, RedirectStandardInput = true, RedirectStandardOutput = true, RedirectStandardError = true
            };
            info.EnvironmentVariables["LLM_VALLEY_PROFILE"] = profile;
            var endpoint = new Uri("https://api.trycloudflare.com/tunnel");
            var proxy = System.Net.WebRequest.DefaultWebProxy;
            if (proxy != null && !proxy.IsBypassed(endpoint)) {
                var via = proxy.GetProxy(endpoint);
                if (via != null && via != endpoint && (via.Scheme == "http" || via.Scheme == "https"))
                    info.EnvironmentVariables["VALLEY_TUNNEL_PROXY"] = via.GetLeftPart(UriPartial.Authority);
            }
            info.EnvironmentVariables["LLM_VALLEY_SESSION"] = token;
            info.EnvironmentVariables.Remove("NODE_OPTIONS");
            info.EnvironmentVariables.Remove("NODE_PATH");
            info.EnvironmentVariables.Remove("LLM_API_KEY");
            info.EnvironmentVariables.Remove("DEEPSEEK_API_KEY");
            engine = new Process { StartInfo = info, EnableRaisingEvents = true };
            engine.Exited += delegate {
                BeginInvoke(new Action(() => {
                    ended = true;
                    CloseResidents();
                    if (engine.ExitCode != 0) {
                        LogEvent("engine-exit " + engine.ExitCode);
                        Error("游戏服务意外停止。请检查程序文件是否完整。");
                    }
                    Close();
                }));
            };
            engine.OutputDataReceived += (s, a) => {
                if (a.Data == null) return;
                int port;
                if (a.Data.StartsWith("VALLEY_READY ") && int.TryParse(a.Data.Substring(13), out port))
                    ready.TrySetResult(port);
                if (a.Data.StartsWith("VALLEY_SAVE_FAILED ")) BeginInvoke(new Action(() => {
                    closing = false;
                    directExit = false;
                    Enabled = true;
                    Text = Title;
                    if (tray!=null) {
                        trayMenu.Enabled=true;
                        ShowFromTray();
                        RefreshTraySafe();
                    }
                    Error(a.Data.Substring("VALLEY_SAVE_FAILED ".Length));
                }));
            };
            engine.Start();
            engine.BeginOutputReadLine();
            engine.BeginErrorReadLine();
            if (await Task.WhenAny(ready.Task, Task.Delay(30000)) != ready.Task)
                throw new TimeoutException("本地服务启动超时。");
            if (closing || ended) return;
            splash.Stage = 1; splash.Invalidate();
            origin = "http://127.0.0.1:" + ready.Task.Result + "/";
            await LoadPage(splash);
            if(closing || ended)return;
            painted.TrySetResult(true);
            splash.Dispose();
            view.Focus();
            SetupTray();
#if SMOKE
            Smoke(view.CoreWebView2);
#endif
        } catch (Exception ex) {
            if (ended) return;
            LogEvent("startup " + ex.GetType().Name + " " + ex.HResult);
            Error("启动失败。请检查程序文件和 Microsoft Edge WebView2 运行时。\n" + ex.Message);
            if (engine == null || !ready.Task.IsCompleted) {
                try { if (engine != null) engine.Kill(); } catch (InvalidOperationException) { }
                ended = true;
            }
            Close();
        }
    }

    void SetupTray()
    {
        trayMenu = new ContextMenuStrip();
        var open = new ToolStripMenuItem("打开拉拉米山谷");
        open.Click += (s,e) => ShowFromTray();
        trayStatus = new ToolStripMenuItem("正在读取小镇状态…") { Enabled=false };
        trayPause = new ToolStripMenuItem("暂停小镇") { Enabled=false };
        trayPause.Click += async (s,e) => await ToggleWorld();
        trayUsage = new ToolStripMenuItem("模型费用估算：读取中…") { Enabled=false };
        trayMenu.Items.Add(open);
        trayMenu.Items.Add(residents);
        trayMenu.Items.Add(new ToolStripSeparator());
        trayMenu.Items.Add(trayStatus);
        trayMenu.Items.Add(trayPause);
        trayMenu.Items.Add(trayUsage);
        trayMenu.Items.Add(new ToolStripSeparator());
        var quit = new ToolStripMenuItem("保存并退出");
        quit.Click += (s,e) => BeginInvoke(new Action(FinishExit));
        trayMenu.Items.Add(quit);
        trayMenu.Items.Add(new ToolStripSeparator());
        askAgain = new ToolStripMenuItem("下次关闭时重新选择") { Enabled=closePreference!="ask" };
        askAgain.Click += (s,e) => {
            SetPreference("ask");
        };
        trayMenu.Items.Add(askAgain);
        AddReleaseMenu();
        tray = new NotifyIcon {
            Icon = Icon,
            Text = "拉拉米山谷",
            ContextMenuStrip = trayMenu,
            Visible = true
        };
        tray.DoubleClick += (s,e) => ShowFromTray();
        trayTimer = new System.Windows.Forms.Timer { Interval=15000 };
        trayTimer.Tick += async (s,e) => await RefreshTray();
        trayMenu.Opening += async (s,e) => {
            trayPause.Enabled=false;
            RefreshTraySafe();
            await LoadResidents();
            await RefreshUsage();
        };
        RefreshTraySafe();
    }

    async void RefreshTraySafe() { await RefreshTray(); }

    async Task<IDictionary<string,object>> GetJson(string path)
    {
        using (var response=await api.GetAsync(origin+path).ConfigureAwait(false)) {
            response.EnsureSuccessStatusCode();
            var body=await response.Content.ReadAsStringAsync().ConfigureAwait(false);
            return new JavaScriptSerializer().DeserializeObject(body) as IDictionary<string,object>;
        }
    }

    async Task RefreshUsage()
    {
        if (loadingUsage || closing || ended) return;
        loadingUsage=true;
        try {
            var usage=await GetJson("api/usage?pricing=deepseek_standard");
            if (ended || closing) return;
            var total=(IDictionary<string,object>)usage["total"];
            trayUsage.Text=String.Format("近期日志 · 按 DeepSeek 标准价估算 ¥{0:F4}",total["estimatedCost"]);
        } catch {
            if (!ended && !closing) trayUsage.Text="费用估算暂不可用";
        } finally { loadingUsage=false; }
    }

    static bool CanToggle(IDictionary<string,object> w)
    {
        return (bool)w["started"] && !(bool)w["settling"] && !(bool)w["settlement"];
    }

    async Task RefreshTray()
    {
        if (closing || ended || toggling) return;
        int id=++refreshId;
        try {
            var w=await GetJson(StatusPath);
            if (closing || ended || id!=refreshId) return;
            bool started=(bool)w["started"], running=(bool)w["running"];
            string status=(bool)w["settling"]?"夜间结算中":(bool)w["settlement"]?"日终回顾":running?"运行中":"已暂停";
            string caption=started?String.Format("{0} · {1} 第{2}天 {3} · {4} 人 · {5}",
                w["town"],w["season"],w["day"],w["clock"],w["residents"],status):"拉拉米山谷 · 主界面";
            trayStatus.Text=caption.Replace("&","&&");
            tray.Text=caption.Length>63?caption.Substring(0,62)+"…":caption;
            pauseAction=running;
            trayPause.Enabled=CanToggle(w);
            trayPause.Text=!started?"请先进入小镇":!trayPause.Enabled?"请在游戏内查看结算":running?"暂停小镇":"恢复小镇";
        } catch {
            if (closing || ended || id!=refreshId) return;
            trayPause.Enabled=false;
            tray.Text=trayStatus.Text="小镇状态暂不可用";
        }
    }

    async Task ToggleWorld()
    {
        if (closing || ended || toggling || !trayPause.Enabled) return;
        bool pause=pauseAction;
        toggling=true;
        ++refreshId;
        trayPause.Enabled=false;
        try {
            var w=await GetJson(StatusPath);
            if (!closing && !ended && CanToggle(w) && (bool)w["running"]==pause) {
                using (var response=await api.PostAsync(origin+(pause?"api/pause":"api/resume"),new StringContent("{}")))
                    response.EnsureSuccessStatusCode();
            }
        } catch (Exception ex) {
            if (!ended && !closing) Error("未能更改小镇状态。\n"+ex.Message);
        } finally { toggling=false; }
        await RefreshTray();
    }

    async Task LoadPage(Splash cover)
    {
            var firstFrame=new TaskCompletionSource<bool>(TaskCreationOptions.RunContinuationsAsynchronously);
            var env = await CoreWebView2Environment.CreateAsync(null, Path.Combine(profile, "WebView"));
            await view.EnsureCoreWebView2Async(env);
            if (closing || ended) return;
            var core = view.CoreWebView2;
            core.ProcessFailed += (s,a) => LogEvent("webview " + a.ProcessFailedKind);
            core.Settings.AreDefaultContextMenusEnabled = false;
            core.Settings.AreDevToolsEnabled = false;
            core.NavigationStarting += (s, a) => {
                a.Cancel = !a.Uri.StartsWith(origin, StringComparison.Ordinal);
                if (a.IsUserInitiated && a.Uri == "https://github.com/DightEndless/LLMValley/releases/latest")
                    try { Process.Start(a.Uri); } catch (Exception ex) { LogEvent(ex.Message); }
            };
            core.NewWindowRequested += (s, a) => { a.Handled = true; };
            core.AddWebResourceRequestedFilter(origin + "*", CoreWebView2WebResourceContext.All);
            core.WebResourceRequested += (s, a) => {
                var url = a.Request.Uri;
                if (url.StartsWith(origin + "api/") || url.StartsWith(origin + "v1/"))
                    a.Request.Headers.SetHeader("Authorization", "Bearer " + token);
            };
            core.WebMessageReceived += (s,a) => {
                if (!a.Source.StartsWith(origin, StringComparison.Ordinal)) return;
                if (a.WebMessageAsJson == "\"valley-ready\"") firstFrame.TrySetResult(true);
                if (a.WebMessageAsJson == "\"valley-fullscreen\"") ToggleFull();
                if (a.WebMessageAsJson.StartsWith("\"valley-companion:", StringComparison.Ordinal)) {
                    var botId = a.WebMessageAsJson.Trim('"').Substring("valley-companion:".Length);
                    BeginInvoke((Action)(async () => await EnterCompanionAsync(botId)));
                }
            };
            await core.AddScriptToExecuteOnDocumentCreatedAsync(@"
                if (window === top) {
                    addEventListener('valley:first-frame', () => chrome.webview.postMessage('valley-ready'), {once:true});
                    addEventListener('keydown', e => {
                        if(e.key === 'F11') {
                            e.preventDefault();
                            if (!e.repeat) chrome.webview.postMessage('valley-fullscreen');
                        }
                    }, true);
                }");
            cover.Stage = 2; cover.Invalidate();
            view.Visible = true;
            core.NavigationCompleted += (s, a) => {
                if (!a.IsSuccess) { firstFrame.TrySetException(new Exception("无法打开游戏界面：" + a.WebErrorStatus)); return; }
            };
            core.Navigate(origin);
            if (await Task.WhenAny(firstFrame.Task, Task.Delay(45000)) != firstFrame.Task)
                throw new TimeoutException("山谷画面加载超时。");
            if (closing || ended) return;
            await firstFrame.Task;
    }

    bool restoring;
    async void ShowFromTray(){await RestorePage();}
    async Task RestorePage()
    {
        if (ended || closing || restoring) return;
        if (hiddenToTray) {
            restoring=true;
            trayTimer.Stop();
            try {
                view=new WebView2 {Dock=DockStyle.Fill,Visible=false};
                Controls.Add(view);
                view.BringToFront();
                using(var cover=new Splash()){
                    Controls.Add(cover);
                    cover.BringToFront();
                    Show();
                    await LoadPage(cover);
                }
                if(closing || ended)return;
                hiddenToTray=false;
            } catch(Exception ex){
                if(!closing && !ended){
                    Hide();
                    view.Dispose();
                    trayTimer.Start();
                    Error("小镇仍在后台。请从托盘重试。\n"+ex.Message);
                }
                return;
            } finally {restoring=false;}
        }
        if (WindowState==FormWindowState.Minimized) WindowState=FormWindowState.Normal;
        Activate();
        view.Focus();
    }

    void SetPreference(string choice)
    {
        try {
            var path=Path.Combine(profile,"close-choice.txt");
            if (choice=="ask") File.Delete(path);
            else File.WriteAllText(path,choice);
            closePreference=choice;
            askAgain.Enabled=choice!="ask";
        } catch (Exception ex) { Error("无法更新关闭选项。\n"+ex.Message); }
    }

    async void RequestClose()
    {
        checkingClose=true;
        try {
            var w=await GetJson(StatusPath);
            if (closing || ended) return;
            string choice=(bool)w["started"]?closePreference:"exit";
            if (choice=="ask") {
                using (var dialog=new CloseChoiceDialog()) {
#if SMOKE
                    dialog.Shown += (s,e) => dialog.BeginInvoke(new Action(() => SmokeChoose(dialog)));
#endif
                    if (dialog.ShowDialog(this)!=DialogResult.OK || dialog.Choice=="return" || closing || ended) return;
                    choice=dialog.Choice;
                    if (dialog.Remember) SetPreference(choice);
                }
            }
            if (choice=="background") CloseToTray();
            else FinishExit();
        } catch {
            if (!ended && !closing) FinishExit();
        } finally { checkingClose=false; }
    }

    void CloseToTray()
    {
        hiddenToTray=true;
        SavePlacement();
        Hide();
        view.Dispose();
        trayTimer.Start();
        RefreshTraySafe();
        tray.ShowBalloonTip(2200,"拉拉米山谷","已移至后台。右键托盘图标可暂停或退出。",ToolTipIcon.Info);

    }

    void FinishExit()
    {
        if (ended || closing) return;
        directExit=true;
        Close();
    }

    void Error(string text)
    {
        LogEvent(closing ? "save-error" : "window-error");
#if SMOKE
        FailSmoke(text);
#else
        MessageBox.Show(this, text, Title, MessageBoxButtons.OK, MessageBoxIcon.Warning);
#endif
    }

    protected override void OnFormClosing(FormClosingEventArgs e)
    {
        base.OnFormClosing(e);
        if (ended || engine == null) return;
        e.Cancel = true;
        if (closing) return;
        if (painted.Task.IsCompleted && !directExit && e.CloseReason==CloseReason.UserClosing) {
            if (!checkingClose && !hiddenToTray) RequestClose();
            return;
        }
        closing = true;
        if (!hiddenToTray) SavePlacement();
        Enabled = false;
        Text = Title + "  ·  正在保存…";
        if (trayTimer!=null) trayTimer.Stop();
        if (trayMenu!=null) trayMenu.Enabled=false;
        try { engine.StandardInput.WriteLine("close"); }
        catch (IOException) { engine.StandardInput.Close(); }
    }

    protected override void OnFormClosed(FormClosedEventArgs e)
    {
        if (trayTimer!=null) { trayTimer.Stop(); trayTimer.Dispose(); }
        CloseResidents();
        if (tray!=null) tray.Dispose();
        if (trayMenu!=null) trayMenu.Dispose();
        api.Dispose();
        base.OnFormClosed(e);
    }
}
