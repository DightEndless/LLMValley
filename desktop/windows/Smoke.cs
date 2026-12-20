// Compiled only into Smoke.exe by build.mjs --smoke. Run twice in a fresh build.
using System;
using System.IO;
using System.Drawing;
using System.Windows.Forms;
using System.Threading.Tasks;
using Microsoft.Web.WebView2.Core;
sealed partial class Valley
{
    sealed partial class CaptionButton
    {
        public void Hover(bool on)
        {
            if (on) OnMouseEnter(EventArgs.Empty); else OnMouseLeave(EventArgs.Empty);
            Update();
        }
    }
    void CheckButtons()
    {
        int w=bar.Controls[0].Width, h=bar.Height;
        using(var sheet=new Bitmap(4*w,6*h))
        using(var g=Graphics.FromImage(sheet))
        using(var buffer=new Bitmap(w,h)) {
            using(var bg=Graphics.FromImage(buffer)) bg.Clear(Color.Magenta);
            for(int row=0;row<6;row++) {
                for(int i=0;i<4;i++) {
                    var button=(CaptionButton)bar.Controls[i];
                    button.Hover(row==i+1);
                    button.DrawToBitmap(buffer,button.ClientRectangle);
                    g.DrawImageUnscaled(buffer,i*w,row*h);
                    button.Hover(false);
                }
            }
            sheet.Save(Path.Combine(profile,"buttons.png"),System.Drawing.Imaging.ImageFormat.Png);
            for(int y=0;y<h;y++) for(int x=0;x<sheet.Width;x++) {
                var idle=sheet.GetPixel(x,y);
                if(idle.ToArgb()==Color.Magenta.ToArgb() || idle!=sheet.GetPixel(x,5*h+y))
                    throw new Exception("Caption button left stale pixels");
            }
        }
    }
    string report;
    int smokeCloseCalls;
    bool startupMoved;
    void SmokeChoose(CloseChoiceDialog dialog)
    {
        smokeCloseCalls++;
        foreach (Control control in dialog.Controls)
            if (control is CheckBox) ((CheckBox)control).Checked=true;
        foreach (Control row in dialog.Controls)
            foreach (Control item in row.Controls)
                if (item.Text=="留在后台") { ((Button)item).PerformClick(); return; }
        dialog.Close();
    }
    async Task HideGame()
    {
        Close();
        while (checkingClose) await Task.Delay(50);
        if (!hiddenToTray || !view.IsDisposed || Visible) throw new Exception("Background failed");
        await RefreshTray();
    }
    void InitSmoke()
    {
        profile = Path.Combine(AppDomain.CurrentDomain.BaseDirectory, "test-profile");
        report = Path.Combine(profile, "result.txt");
        ClientSize = new System.Drawing.Size(1280, 680);
    }
    void CaptureWindow(string name, System.Drawing.Image page)
    {
        using (var bitmap=new System.Drawing.Bitmap(Width,Height)) {
            using(var g=System.Drawing.Graphics.FromImage(bitmap)) g.Clear(BackColor);
            bar.DrawToBitmap(bitmap,bar.Bounds);
            if (page==null) splash.DrawToBitmap(bitmap,splash.Bounds);
            else using(var g=System.Drawing.Graphics.FromImage(bitmap)) g.DrawImage(page,view.Bounds);
            bitmap.Save(Path.Combine(profile,name+".png"),System.Drawing.Imaging.ImageFormat.Png);
        }
    }
    void FailSmoke(string message)
    {
        File.AppendAllText(report, message + "\n");
        Environment.ExitCode = 1;
    }
    async Task SampleMemory(CoreWebView2Environment env,string phase){
        await Task.Delay(3500);
        long bytes;
        using(var host=System.Diagnostics.Process.GetCurrentProcess()) bytes=host.PrivateMemorySize64;
        engine.Refresh();
        File.AppendAllText(report,"Engine MiB="+engine.PrivateMemorySize64/1048576+" ");
        var processes=env.GetProcessInfos();
        foreach(var info in processes)
            using(var p=System.Diagnostics.Process.GetProcessById(info.ProcessId)) bytes+=p.PrivateMemorySize64;
        File.AppendAllText(report,phase+" WebView processes="+processes.Count+" MiB="+bytes/1048576+"\n");
    }
    static long GpuTicks(System.Collections.Generic.List<int> ids){
        var counters=new System.Diagnostics.PerformanceCounterCategory("GPU Engine").ReadCategory()["Running Time"];
        long total=0;
        foreach(string key in counters.Keys){
            int id;
            if(key.EndsWith("_engtype_3D",StringComparison.OrdinalIgnoreCase) &&
                int.TryParse(key.Split('_')[1],out id) && ids.Contains(id))total+=counters[key].RawValue;
        }
        return total;
    }
    async Task MeasurePets(CoreWebView2Environment env,string label,bool saving,params Companion[] pets){
        foreach(var p in pets)p.Benchmark(saving);
        await Task.Delay(1500);
        var ids=new System.Collections.Generic.List<int>();
        using(var host=System.Diagnostics.Process.GetCurrentProcess())ids.Add(host.Id);
        foreach(var info in env.GetProcessInfos())ids.Add(info.ProcessId);
        var gpu=await Task.Run(()=>GpuTicks(ids));
        long cpu=0,bytes=0;
        foreach(int id in ids)using(var p=System.Diagnostics.Process.GetProcessById(id))cpu-=p.TotalProcessorTime.Ticks;
        var frames=Array.ConvertAll(pets,p=>p.Frames);
        var timer=System.Diagnostics.Stopwatch.StartNew();
        await Task.Delay(8000);
        double seconds=timer.Elapsed.TotalSeconds;
        string fps="";
        for(int i=0;i<pets.Length;i++)fps+=" "+((pets[i].Frames-frames[i])/seconds).ToString("F1");
        foreach(int id in ids)using(var p=System.Diagnostics.Process.GetProcessById(id)){
            cpu+=p.TotalProcessorTime.Ticks;bytes+=p.PrivateMemorySize64;
        }
        var delta=await Task.Run(()=>GpuTicks(ids))-gpu;
        File.AppendAllText(report,String.Format("{0} CPU={1:F2}% 3D={2:F2}% private={3}MiB fps={4}\n",
            label,cpu/1e5/seconds/Environment.ProcessorCount,delta/1e5/timer.Elapsed.TotalSeconds,bytes/1048576,fps));
        foreach(var p in pets){p.Benchmark(false);p.BenchmarkScene=null;}
    }
    Companion offlinePet;
    async Task CheckCompanion(CoreWebView2Environment env){
        bool bench=Array.IndexOf(Environment.GetCommandLineArgs(),"--bench")>=0;
        await SampleMemory(env,"background");
        await LoadResidents();
        if(residents.DropDownItems.Count==2){
            using(var content=new System.Net.Http.StringContent("{\"name\":\"晚晴\",\"housing\":\"shared\"}",System.Text.Encoding.UTF8,"application/json"))
            using(var response=await api.PostAsync(origin+"api/bots",content)){
                if(!response.IsSuccessStatusCode)throw new Exception(await response.Content.ReadAsStringAsync());
            }
            await LoadResidents();
        }
        if(!residents.Enabled)throw new Exception("No residents for companion");
        var roster=await GetJson("api/bots?view=companion");
        string session=(string)roster["session"];
        await StartRotation(session,5);
        var first=visitor;
        if(first==null)throw new Exception("Rotation did not start");
        await Task.Delay(2200);
        first.CheckLayout();
        await Task.Delay(1800);
        await Rotate(session,rotation);
        if(visitor==null || visitor==first || !first.IsDisposed || companions.Count!=1)throw new Exception("Rotation failed");
        CloseResidents();
        File.AppendAllText(report,"Layout, fullscreen and rotation OK\n");
        residents.DropDownItems[0].PerformClick();
        for(int i=0;i<50 && companions.Count==0;i++)await Task.Delay(100);
        if(companions.Count==0)throw new Exception("Resident launch failed");
        using(var pet=new System.Collections.Generic.List<Companion>(companions.Values)[0]){
            env=pet.Runtime;
            await SampleMemory(env,"companion");
            if(pet.Frames<3)throw new Exception("Companion did not paint");
            if(!pet.Synced)throw new Exception("Resident sync failed");
            offlinePet=pet;
            for(int i=0;i<40 && pet.Synced;i++)await Task.Delay(100);
            if(pet.Synced)throw new Exception("Disconnect not observed");
            offlinePet=null;
            for(int i=0;i<40 && !pet.Synced;i++)await Task.Delay(100);
            if(!pet.Synced || pet.IsDisposed)throw new Exception("Reconnect failed");
            File.AppendAllText(report,"Reconnect OK; displays="+Screen.AllScreens.Length+"\n");
            if(bench)await MeasurePets(env,"one",false,pet);
            residents.DropDownItems[1].PerformClick();
            await SampleMemory(env,"pair");
            if(companions.Count!=2)throw new Exception("Second invitation failed");
            var other=new System.Collections.Generic.List<Companion>(companions.Values).Find(p=>p!=pet);
            if(!other.Synced || other.Frames<3 || pet.Bounds.IntersectsWith(other.Bounds))throw new Exception("Pair overlap or sync failed");
            if(bench){
                await MeasurePets(env,"two",false,pet,other);
                await MeasurePets(env,"eco",true,pet,other);
                pet.Hide();other.Hide();
                await MeasurePets(env,"both hidden",false,pet,other);
                await Task.Delay(24000);
                if(pet.Rendering || other.Rendering)throw new Exception("Hidden renderer retained");
                await MeasurePets(env,"released",false,pet,other);
                int a=pet.Frames,b=other.Frames;
                var wake=System.Diagnostics.Stopwatch.StartNew();
                pet.Show();other.Show();
                while((pet.Frames==a || other.Frames==b) && wake.ElapsedMilliseconds<8000)await Task.Delay(20);
                if(pet.Frames==a || other.Frames==b)throw new Exception("Cold resume failed");
                File.AppendAllText(report,"Both resumed in ms="+wake.ElapsedMilliseconds+"\n");
                await MeasurePets(env,"resumed",false,pet,other);
            }
            pet.CheckPairMotion(other);
            File.AppendAllText(report,"Phone, courtyard and drag pin OK\n");
            pet.CheckMenu(profile);
            pet.Chat.CheckPair(other.Chat);
            await pet.Chat.Check(profile);
            if(other.Chat.ReceivedTest)throw new Exception("Message went to wrong resident");
            File.AppendAllText(report,"Companion chat OK\n");
            pet.Hide();
            int n=pet.Frames;
            await SampleMemory(env,"hidden");
            if(n!=pet.Frames || !other.Visible)throw new Exception("Pair hide failed");
            pet.Recall();
            await Task.Delay(1000);
            if(pet.Frames<=n)throw new Exception("Companion failed to resume");
            pet.TestClick(false);
            pet.TestClick(true);
            await Task.Delay(SystemInformation.DoubleClickTime+100);
            if(restoring || !hiddenToTray)throw new Exception("Drag returned to game");
            pet.TestClick(false);
            pet.TestClick(false);
            for(int i=0;i<500 && (hiddenToTray || restoring || !located);i++)await Task.Delay(100);
            if(!located || !Visible || hiddenToTray || companions.Count!=2 || !pet.Visible || !other.Visible)
                throw new Exception("Companion locate or coexistence failed");
            CloseResidents();
            File.AppendAllText(report,"Double click locate OK\n");
            await HideGame();
        }
        await SampleMemory(env,"closed");
    }
    async Task ReviewStep(CoreWebView2 core, string selector, string name){
        var js="(()=>{const b=document.querySelector('"+selector+"');if(!b)return false;b.click();return true})()";
        if(await core.ExecuteScriptAsync(js)!="true")throw new Exception("Missing "+selector);
        await Task.Delay(850);
        using(var f=File.Create(Path.Combine(profile,name+".png")))
            await core.CapturePreviewAsync(CoreWebView2CapturePreviewImageFormat.Png,f);
    }
    async void Smoke(CoreWebView2 core)
    {
        try {
            bool resume = File.Exists(Path.Combine(profile, "home.png"));
            await Task.Delay(500);
            if (startupMoved) throw new Exception("Window moved or resized during startup");
            File.AppendAllText(report, "Stable startup: " + Bounds + " " + WindowState + "\n");
            if (Array.IndexOf(Environment.GetCommandLineArgs(), "--window-controls") >= 0)
                await CheckWindowControls(core);
            CheckButtons();
            CheckCloseDialog();
            await RefreshTray();
            if (trayPause.Enabled || !trayStatus.Text.Contains("主界面")) throw new Exception("Inactive title state failed");
            var action = resume ? "continue" : "demo";
            for (int i = 0; i < 80; i++) {
                if (await core.ExecuteScriptAsync("!!document.querySelector('[data-title-action=" + action + "]')") == "true") break;
                await Task.Delay(250);
            }
            await Task.Delay(2400);
            using (var f = File.Create(Path.Combine(profile, resume ? "resume.png" : "home.png")))
                await core.CapturePreviewAsync(CoreWebView2CapturePreviewImageFormat.Png, f);
            using (var page = System.Drawing.Image.FromFile(Path.Combine(profile, resume ? "resume.png" : "home.png"))) CaptureWindow("window",page);
            File.AppendAllText(report, await core.ExecuteScriptAsync("document.querySelector('#start-screen').innerText.slice(0,400)") + "\n");
            bool review=!resume && Array.IndexOf(Environment.GetCommandLineArgs(),"--review")>=0;
            if(review){
                await ReviewStep(core,"[data-title-action=new]","rules");
                await ReviewStep(core,".lv-wizard-footer .lv-primary","resident");
                await core.ExecuteScriptAsync("document.querySelector('.lv-closet').scrollIntoView({block:'center'})");
                await ReviewStep(core,".lv-closet > .lv-actions:first-child button:last-child","outfits");
                await ReviewStep(core,".lv-closet > .lv-actions:first-child button:nth-child(4)","face");
                if(await core.ExecuteScriptAsync("(()=>{const p=document.querySelector('.lv-face-controls'),e=p.querySelector('select');e.value='starry';e.dispatchEvent(new Event('change'));p.querySelector('input[type=checkbox]').click();const r=p.querySelectorAll('input[type=color]')[1];r.value='#2452e0';r.dispatchEvent(new Event('input'));return !r.disabled&&e.value==='starry'})()")!="true")
                    throw new Exception("Eye controls unavailable");
                await ReviewStep(core,".lv-closet > .lv-actions:first-child button:nth-child(4)","eyes");
                if(await core.ExecuteScriptAsync("document.querySelector('.lv-face-controls select').value==='starry' && document.querySelectorAll('.lv-face-controls input[type=color]')[1].value==='#2452e0'")!="true")
                    throw new Exception("Eye changes lost");
                await ReviewStep(core,".lv-roster-bar .lv-actions button:nth-child(2)","pair");
                await ReviewStep(core,".lv-wizard-footer .lv-primary","summary");
                await ReviewStep(core,".lv-wizard-footer .lv-primary","departure");
                action="new-town";
            }
            else if (await core.ExecuteScriptAsync("(()=>{const b=document.querySelector('[data-title-action=" + action + "]');if(!b)return false;b.click();return true})()") != "true")
                throw new Exception("Missing action: " + action);
            await Task.Delay(4500);
            using (var f = File.Create(Path.Combine(profile, action + ".png")))
                await core.CapturePreviewAsync(CoreWebView2CapturePreviewImageFormat.Png, f);
            if (await core.ExecuteScriptAsync("document.querySelector('#start-screen').hidden") != "true")
                throw new Exception("Title did not close");
            File.AppendAllText(report, action + " OK\n");
            if(review){
                if(await core.ExecuteScriptAsync("document.getElementById('trace-auto-translate').checked")!="false")
                    throw new Exception("Translation must default to off");
                await ReviewStep(core,"#btn-chat-drawer","chat");
                await ReviewStep(core,"#chat-mode","models");
                await ReviewStep(core,"#btn-test-llm","probe-consent");
                await ReviewStep(core,".lv-confirm-dialog button:first-child","probe-cancelled");
                await ReviewStep(core,"[data-manage-tab=save-settings]","settings");
                if(await core.ExecuteScriptAsync("document.querySelector('#companion-impressions select').length")!="2")
                    throw new Exception("Missing directional impressions");
                await core.ExecuteScriptAsync("(()=>{const t=document.querySelector('#companion-impressions textarea');t.value='他总记得给我留一条鱼。';t.dispatchEvent(new Event('input'));t.scrollIntoView({block:'center'})})()");
                await ReviewStep(core,"#companion-impressions button","impression");
                if(await core.ExecuteScriptAsync("document.querySelector('#companion-impressions span').textContent==='已保存'")!="true")
                    throw new Exception("Impression not saved");
                await ReviewStep(core,"[data-manage-tab=console]","usage");
                if(await core.ExecuteScriptAsync("document.querySelectorAll('#chat-bot-tabs [data-chat-tab]').length")!="3")
                    throw new Exception("Two residents and group expected");
                await core.ExecuteScriptAsync("document.querySelector('.lv-uc-bar input').value='12'");
                await ReviewStep(core,".lv-uc-bar input + button","limited");
                if(Convert.ToInt32((await GetJson("api/state"))["callAllowance"])!=12)
                    throw new Exception("Call allowance not applied");
                await ReviewStep(core,".lv-uc-bar input + button + button","unlimited");
                await ReviewStep(core,"#btn-close-manage","closed-settings");
                await ReviewStep(core,"#btn-close-chat","closed-chat");
                await ReviewStep(core,"[data-bot-modal=actions]","journal");
                await ReviewStep(core,"#bot-detail-close","closed-journal");
                await ReviewStep(core,"#trace-auto-translate","translation-permission");
                await ReviewStep(core,".lv-confirm-dialog button:first-child","translation-cancelled");
                if(await core.ExecuteScriptAsync("document.getElementById('trace-auto-translate').checked")!="false")
                    throw new Exception("Translation consent not respected");
                view.Dock=DockStyle.None;
                var dpi=Double.Parse(await core.ExecuteScriptAsync("devicePixelRatio"),System.Globalization.CultureInfo.InvariantCulture);
                view.Size=new Size((int)(390*dpi),(int)(844*dpi));
                await Task.Delay(500);
                await ReviewStep(core,"#btn-pause","narrow");
                var geometry=await core.ExecuteScriptAsync("(()=>{const r=s=>document.querySelector(s).getBoundingClientRect();return [innerWidth,innerHeight,r('#bot-card').bottom,r('#btn-pause').top,r('#hud-run-status').bottom,r('#btn-map-switcher').top]})()");
                File.AppendAllText(report,"Narrow bounds "+geometry+"\n");
                if(await core.ExecuteScriptAsync("(()=>{const r=s=>document.querySelector(s).getBoundingClientRect();return r('#bot-card').bottom<=r('#btn-pause').top && r('#hud-run-status').bottom<=r('#btn-map-switcher').top})()")!="true")
                    throw new Exception("Narrow HUD overlap");
                view.Dock=DockStyle.Fill;
                await ReviewStep(core,"#btn-pause","wide");
                File.AppendAllText(report,"Wizard, translation opt-out and narrow HUD OK\n");
            }
            int prompts=resume?0:1;
            await HideGame();
            if (!hiddenToTray || tray==null || !tray.Visible)
                throw new Exception("Close did not keep the engine in the system tray");
            if (File.ReadAllText(Path.Combine(profile,"close-choice.txt"))!="background" || smokeCloseCalls!=prompts)
                throw new Exception("Remembered close choice was not saved");
            await ToggleWorld();
            var state=await GetJson("api/state");
            if (Convert.ToBoolean(state["running"])) throw new Exception("Tray pause failed");
            if(Array.IndexOf(Environment.GetCommandLineArgs(),"--companion")>=0)
                await CheckCompanion(await CoreWebView2Environment.CreateAsync(null,Path.Combine(profile,"WebView")));
            await ToggleWorld();
            state=await GetJson("api/state");
            if (!Convert.ToBoolean(state["running"])) throw new Exception("Tray resume failed");
            await RefreshUsage();
            if (!trayStatus.Text.Contains("第") || !trayStatus.Text.Contains("人") ||
                !trayUsage.Text.Contains("标准价估算"))
                throw new Exception("Tray status or usage estimate did not load");
            await RestorePage();
            if (!Visible || hiddenToTray || view.IsDisposed || view.CoreWebView2.IsMuted) throw new Exception("Tray restore failed");
            await HideGame();
            if (!hiddenToTray || smokeCloseCalls!=prompts) throw new Exception("Remembered background choice was not applied");
            foreach (ToolStripItem item in trayMenu.Items) {
                var menuItem=item as ToolStripMenuItem;
                if (menuItem!=null && menuItem.Text=="下次关闭时重新选择") menuItem.PerformClick();
            }
            if (File.Exists(Path.Combine(profile,"close-choice.txt")))
                throw new Exception("Tray menu did not reset the remembered choice");
            await RestorePage();
            await HideGame();
            if (!hiddenToTray || smokeCloseCalls!=prompts+1)
                throw new Exception("Reset close choice did not ask again");
            File.AppendAllText(report,"tray pause/resume/restore OK\n");
            FinishExit();
        } catch (Exception e) { FailSmoke(e.Message); FinishExit(); }
        if (!closing && !ended && !hiddenToTray) FinishExit();
    }

    async Task CheckWindowControls(CoreWebView2 core)
    {
        ((Button)bar.Controls[0]).PerformClick();
        if (bar.Visible || Bounds != System.Windows.Forms.Screen.FromControl(this).Bounds) throw new Exception("Fullscreen failed");
        await core.ExecuteScriptAsync("dispatchEvent(new KeyboardEvent('keydown',{key:'F11'}))");
        await Task.Delay(350);
        if (!bar.Visible) throw new Exception("F11 bridge did not restore title bar");
        ((System.Windows.Forms.Button)bar.Controls[2]).PerformClick();
        if (WindowState != System.Windows.Forms.FormWindowState.Maximized) throw new Exception("Maximize failed");
        ((System.Windows.Forms.Button)bar.Controls[2]).PerformClick();
        if (!bar.Visible || WindowState != System.Windows.Forms.FormWindowState.Normal) throw new Exception("Restore failed");
    }

    void CheckCloseDialog()
    {
        using (var dialog=new CloseChoiceDialog()) {
            dialog.Show(this);
            Application.DoEvents();
            using(var shot=new System.Drawing.Bitmap(dialog.Width,dialog.Height)) {
                dialog.DrawToBitmap(shot,new System.Drawing.Rectangle(0,0,dialog.Width,dialog.Height));
                shot.Save(Path.Combine(profile,"close-choice.png"),System.Drawing.Imaging.ImageFormat.Png);
            }
            if (((System.Windows.Forms.Button)dialog.AcceptButton).Text!="保存并退出")
                throw new Exception("Save and exit is not the default close action");
            foreach(System.Windows.Forms.Control control in dialog.Controls)
                if(control is System.Windows.Forms.CheckBox && ((System.Windows.Forms.CheckBox)control).Checked)
                    throw new Exception("Remember choice must be opt-in");
            ((System.Windows.Forms.Button)dialog.AcceptButton).PerformClick();
            if (dialog.Choice!="exit" || dialog.DialogResult!=System.Windows.Forms.DialogResult.OK)
                throw new Exception("Default close choice failed");
        }
    }
}
