# Linux / macOS 桌面预览

仓库建好后，在默认分支的 Actions → Valley desktop previews → Run workflow 手动运行。两个任务独立构建，仅保存 7 天的测试附件，不发 Release。私有仓库运行前请核对 Actions 额度，尤其是 macOS。

- Ubuntu x64：解开内部 tar.gz，在图形桌面启动 LLM-Valley。无托盘的桌面可以从任务栏恢复。数据在 ~/.config/LaramieValley（遵循 XDG_CONFIG_HOME）。
- Apple Silicon：解开内部 zip，启动 LLM-Valley.app。数据在 ~/Library/Application Support/LaramieValley。仅本地临时签名，未做 Developer ID 签名和公证；下载后 Gatekeeper 可能阻止启动。未覆盖 Intel Mac。
- 两端都内置 Node。关闭已进入的本机小镇可保存退出或留在后台；后台可能产生模型费用。远程连接只关闭本地客户端。
- 检查附件里的 valley-smoke.png 是否正确显示中文及 3D 地景。自动检查用隔离目录从页面创建模拟存档，退出后核对保存时间。Linux 自动检查用虚拟显示和软件渲染，不代表实机帧率。
- 试装时再测：从下载包启动、F11、后台静音及恢复、托盘暂停、保存后重开继续、扫码配对。Linux 优先使用开启 3D 加速的桌面虚拟机。macOS 需另测首次打开、Dock 和菜单栏行为。

原生构建：在对应平台的仓库根目录使用 Node 24.14.0，依次执行 npm ci、npm ci --prefix desktop/unix、node desktop/unix/build.mjs。输出 tmp/native。Windows 可用 node desktop/unix/build.mjs --stage 生成测试目录，以 Electron 45.7.0 加载该目录并传 --valley-smoke。正式 Windows 外壳仍用 desktop/windows。

## 窗口和存档

窗口记住位置、尺寸和最大化状态；更换显示器后会将窗口移回可见区域。关闭本机小镇时可记住选择，从托盘或「拉拉米山谷」菜单重设。Linux 按 Alt 显示菜单；Ctrl+Q（Mac 用 Cmd+Q）保存退出。后台静音，恢复窗口时解除静音。托盘费用按近期日志和 DeepSeek 标准价估算，不是实际账单。

版本改变时，启动引擎前会将 saves 内的 JSON 复制到 backups 下的独立目录。备份失败时停止启动，检查磁盘空间和目录权限后重试。还原时通过存档管理导入 JSON，另取存档名。

构建需要同时包含 assets/brand/llm-valley-logo-v1.png。自动检查另附 valley-start.png 启动画面，并检查记住的关闭偏好、后台静音、恢复声音与保存退出。运行 node --test desktop/unix/profile.test.cjs 检查升级备份与窗口偏好。
