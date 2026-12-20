using System;
using System.Diagnostics;
using System.IO;
using System.Net.Http;
using System.Windows.Forms;
using System.Collections.Generic;
using System.Web.Script.Serialization;
using Microsoft.Web.WebView2.Core;

sealed partial class Valley
{
    static readonly Version BuildVersion = typeof(Valley).Assembly.GetName().Version;

    void LogEvent(string code)
    {
        try {
            var path = Path.Combine(profile, "desktop.log");
            if (File.Exists(path) && new FileInfo(path).Length > 262144) {
                File.Copy(path, path + ".old", true);
                File.Delete(path);
            }
            File.AppendAllText(path, DateTimeOffset.Now.ToString("o") + " " + BuildVersion + " " + code + Environment.NewLine);
        } catch (IOException) { } catch (UnauthorizedAccessException) { }
    }

    bool CheckRuntime()
    {
        Application.ThreadException += (s,e) => {
            LogEvent("ui " + e.Exception.GetType().Name + " " + e.Exception.HResult);
            Error("窗口发生异常，请保存并重启。诊断记录位于用户数据目录的 desktop.log。");
        };
        AppDomain.CurrentDomain.UnhandledException += (s,e) => LogEvent("fatal " + e.ExceptionObject.GetType().Name);
        if (!File.Exists(Path.Combine(AppDomain.CurrentDomain.BaseDirectory,"game","node.exe"))) {
            LogEvent("missing-node");
            Error("找不到 game 目录中的 node.exe，请完整解压或重新安装。");
            return false;
        }
        try {
            if (!String.IsNullOrEmpty(CoreWebView2Environment.GetAvailableBrowserVersionString())) return true;
        } catch (WebView2RuntimeNotFoundException) { }
        LogEvent("missing-webview2");
        if (MessageBox.Show("需要 Microsoft Edge WebView2 才能显示游戏。现在打开微软官方下载页吗？安装后请重新启动游戏。",
            Title, MessageBoxButtons.YesNo, MessageBoxIcon.Information)==DialogResult.Yes)
            Process.Start("https://developer.microsoft.com/microsoft-edge/webview2/");
        return false;
    }

    void BackupOnUpgrade()
    {
        var marker = Path.Combine(profile,"last-version.txt");
        var current = BuildVersion.ToString(3);
        var saves = Path.Combine(profile,"saves");
        try {
            if (File.Exists(marker) && File.ReadAllText(marker)==current) return;
            if (Directory.Exists(saves)) {
                var backup = Path.Combine(profile,"backups","before-" + current + "-" + DateTime.Now.ToString("yyyyMMdd-HHmmssfff"));
                foreach (var path in Directory.GetFiles(saves,"*.json")) {
                    Directory.CreateDirectory(backup);
                    File.Copy(path, Path.Combine(backup,Path.GetFileName(path)));
                }
            }
            File.WriteAllText(marker,current);
        } catch (Exception ex) {
            throw new IOException("无法备份已有存档，请检查磁盘空间与用户目录写入权限。原存档未更改。",ex);
        }
    }

    void AddReleaseMenu()
    {
        trayMenu.Items.Add(new ToolStripSeparator());
        trayMenu.Items.Add("打开用户数据目录",null,(s,e) => Process.Start(profile));
        var update = new ToolStripMenuItem("检查更新 · v" + BuildVersion.ToString(3));
        trayMenu.Items.Add(update);
        update.Click += async (s,e) => {
            if (Repository.Length==0) {
                MessageBox.Show("当前为本地测试版，尚未连接公开发布仓库。",Title);
                return;
            }
            update.Enabled=false;
            try {
                using (var client=new HttpClient { Timeout=TimeSpan.FromSeconds(10) }) {
                    client.DefaultRequestHeaders.UserAgent.ParseAdd("LLM-Valley/" + BuildVersion.ToString(3));
                    var raw = await client.GetStringAsync("https://api.github.com/repos/" + Repository + "/releases/latest");
                    if (ended || closing) return;
                    var info = new JavaScriptSerializer().Deserialize<Dictionary<string,object>>(raw);
                    var latest = Version.Parse(((string)info["tag_name"]).TrimStart('v'));
                    if (latest > BuildVersion) {
                        if (MessageBox.Show("发现新版本 v" + latest + "，打开发布页查看更新？",Title,MessageBoxButtons.YesNo)==DialogResult.Yes)
                            Process.Start("https://github.com/" + Repository + "/releases/latest");
                    } else MessageBox.Show("当前已是最新版本。",Title);
                }
            } catch (Exception) {
                if (!ended && !closing) MessageBox.Show("无法读取发布信息，请稍后再试。",Title);
            } finally { if (!ended) update.Enabled=true; }
        };
    }
}
