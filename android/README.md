# 拉拉米山谷 · Android ARM64

## 7.5 · 存档搬家与服务器连接

安装预览版 `tmp/android/valley-preview.apk`。首次启动会解包资源。手机端点右下角「菜单」可打开存档设置和服务器连接；平板横屏使用顶部工具栏。

- **导出到文件**：先保存并返回主页 → 存档管理 → 导出 JSON，在系统文件选择器里指定位置。导出的是上次已保存进度，可能含聊天和日记。备份应保存在应用目录外。
- **导入另一台设备**：传输 JSON 后，进入存档管理 → 导入 JSON → 选择 JSON 备份 → 确认。可保留自动生成的标识或修改为新标识。导入不会覆盖原档，也不会自动加载。列表按原保存时间排序。文件和导入请求均受 8 MiB 限制。
- **连接服务器**：在标题页填入完整地址与令牌。公网请用 HTTPS，HTTP 只用于可信内网。连接后档案室操作针对服务器，导入也会上传到服务器。需要把远端进度带回手机时，在远程档案室选择「复制到本机」，再到「连接服务器」恢复本机默认。副本与原档不再同步，模型密钥另配。
- **服务器离线**：启动时等候约 15 秒，点「返回本机」清除本机记录的连接地址和令牌。已复制的存档可离线加载。在线模型仍需要网络。

### 打包与签名

使用下方 Windows 构建环境，先运行 npm ci 和 python android/prepare.py。项目根目录运行：

    ./android/build.ps1 -Preview
    ./android/build.ps1 -Release -Unsigned

预览版包名 org.llmvalley.preview，使用本地调试签名。未签名发行候选包位于 tmp/android/LLM-Valley-0.1.0-Android-arm64-unsigned.apk，包名 org.llmvalley.app，不能直接安装。正式签名使用独立保管的发行密钥，在受信任构建环境配置 VALLEY_KEYSTORE、VALLEY_KEY_ALIAS、VALLEY_STORE_PASSWORD，密钥密码不同时另设 VALLEY_KEY_PASSWORD，再运行 ./android/build.ps1 -Release。不要提交密钥或密码。升级发行版需沿用密钥并增加 preview/AndroidManifest.xml 中的 versionCode。两种包名不共享数据，切换前请导出 JSON。

2026-12-17 验收：平板导出第 3 天 JSON，手机保留第 2 天原档并导入加载；临时电脑服务经 ADB 端口转发验证缺令牌拒绝、鉴权连接和远端复制。关闭测试服务后，平板冷启动返回本机，三个存档并存，成功加载「山谷驿站」副本并推进时钟。未实测公网 HTTPS、16 KB 设备或正式签名。预览和发行包改用 resvg-wasm 2.6.2，避免引入仅 4 KB 对齐的 resvg 原生库。旧引擎探针仍使用原生库。

## 早期引擎验证包（仅开发）


仅供开发测试，包名 org.llmvalley.probe，使用独立应用目录与调试签名。不要输入真实密钥或用作长期存档。每次新进程启动会新建一个模拟小镇，加速到第二天，保存、返回标题、加载、暂停并显示 WebView。没有电脑端服务依赖。

### Windows 构建

根目录执行 npm ci。使用 PowerShell 7.4+，Python 3.12+，设置 JAVA_HOME（JDK 17）、VALLEY_BUILD_TOOLS（Android Build Tools 35 目录）、VALLEY_ANDROID_JAR（API 35 android.jar 的完整路径）、ANDROID_NDK_HOME（NDK r28c）。从仓库根目录执行：

    python android/prepare.py
    ./android/build.ps1
    adb -t <transport_id> install -r tmp/android/probe.apk
    adb -t <transport_id> shell am start -n org.llmvalley.probe/.Main
    adb -t <transport_id> shell run-as org.llmvalley.probe cat files/result.json

不要公开 files/status，其中含临时会话信息。prepare.py 下载完整 Node 24.22.1-0 移动版、JNA 5.17.0 和 resvg 2.6.2，使用 NDK 的 libc++。首次验证时按 ZIP 范围提取了 Node 和 NDK 中所需的 ARM64 库，无需覆盖本机现有 SDK。pack.py 为 resvg 增加显式 libnode.so 依赖，使 Android 链接器可解析 N-API。

### 2026-12-16 真机记录

小米平板 23043RP34C，Android 14，arm64-v8a，4 KB 内存页。Node v24.22.1，Resvg 渲染探针成功。海湾镇漫游第 1 天 → 春季第 2 天 06:00，保存前后均 1 人、暂停；读档后日结算面板由打开变为关闭（后端替换世界会清空临时状态）。WebView 已显示农场和 HUD。此次是在同一进程内读回磁盘存档，不含杀进程重启续档。

正式版需改为正常标题入口，完成会话凭据隔离、按版本解包、生命周期与退出保存、后台通知、16 KB 原生依赖适配及第三方许可整理。当前验证包只面向 ARM64 4 KB 测试设备。
## 7.3 · 拉拉米山谷预览版

安装 tmp/android/valley-preview.apk（org.llmvalley.preview），桌面点击芽苗图标「拉拉米山谷」。与引擎测试包独立，正常启动不创建新存档。首次进入可点快速体验；再次启动点继续游戏。按系统返回键先退出子页面，再确认保存退出。切到后台会请求暂停并保存本机小镇，返回后手动点继续；主动开启后台生活见 7.4。系统强杀前未必有保存机会，重要进度请主动保存退出。

沿用上述构建环境，执行 python android/prepare.py 后运行 ./android/build.ps1 -Preview。复用 desktop/windows/icon.mjs、desktop/unix/splash.html 和 assets/brand/llm-valley-logo-v1.png。签名使用 tmp/android/debug.jks，更新测试包请保留同一密钥。运行资源按安装时间解包，存档独立放在应用内部 files/profile 下。卸载会清除本机数据。仅用于内部测试。

真机已验证：快速体验、系统返回保存退出、冷启动继续、退后台暂停、覆盖安装保留进度、建镇向导返回、平板横竖屏标题布局。后续手机与远程测试见 7.4、7.5。

## 7.4 · 后台生活

打开本机存档，按系统返回键 → 后台生活，首次需允许通知。保留原有运行或暂停状态；直接按 Home 或切应用依旧请求暂停并保存。后台暂停 WebView 计时器，游戏由内嵌 Node 运行。回到主窗口后本次后台生活结束，下次离开需重新选择。远程存档由对应服务器运行。

点按通知打开独立小面板，可暂停、恢复、回到山谷或保存退出。系统允许展开通知时也可以直接使用通知动作。通知约 12 秒刷新一次；结算中或等候查看日结时需回到游戏处理。通知仅取天气、日期、时间、镇名、居民名及动作类别，不复制聊天正文。社交软件仍复用游戏内原有桥接。暂停小镇时间不等于断开所有外部服务；不再使用时请保存退出。

测试记录：Android 14 小米平板和 Android 16 手机（均为 ARM64、4 KB 页）均实测后台推进到日结。手机实测通知面板暂停、恢复、保存退出、冷启动续档、回到山谷和普通 Home 暂停。手机小镇菜单含本机设置、连接和返回主页。未测试长时间锁屏、系统极限省电、真实社交消息或付费模型。没有申请唤醒锁或电池白名单，系统休眠和强制停止会影响运行。当前前台服务类型为 specialUse，应用商店发行前需另行核对声明和审核要求。
