# 在 Linux 上运行拉拉米山谷

一个服务对应一个私人山谷。服务器运行游戏逻辑并提供网页，3D 渲染交给浏览器。关掉浏览器不会暂停已开始的游戏；重启服务后需从主菜单重新进入存档，避免无人时自动消耗模型额度。

## 需要多少资源？

Ubuntu 24.04、Node 24.22.3 实测：在 2 核、约 4 GiB 的共享主机上，用临时 systemd 用户服务限制游戏进程组使用 1 核、768 MiB，禁用该组交换空间。启动约 219 MiB，四居民模拟运行约 224 MiB，整个首轮服务峰值约 225 MiB（cgroup 口径）。四居民在速度 6 下观测 42 秒，消耗约 0.80 CPU 秒，平均占一个核心约 1.9%。随后调至速度 100 完成跨日，停服重启后手动载入，四名居民和第 2 天 06:00 进度一致。

这是无持续浏览器连接的短测，不含系统开销、真实模型和长期日志。默认日终结算会等待确认；想连续挂机，请开启自动继续。发行服务文件通过 systemd 静态校验，实测使用临时单元和 SSH 隧道，未验证公网 HTTPS。

## 首次安装

准备使用 systemd 的 Linux、Node.js 24 LTS 和 npm。以下命令假设 Node 安装在 /usr/bin/node，先用 `/usr/bin/node -v` 确认。无需桌面、显卡或 Electron。

在开发机项目根目录执行 `npm run build:vps`，把 tmp/vps 下的 Server.tar.gz 传到服务器。以普通用户在压缩包所在目录执行（首次安装，目标目录必须不存在）：

```sh
set -e
stage=$(mktemp -d)
tar -xzf LLM-Valley-0.1.0-Server.tar.gz -C "$stage"
cd "$stage"
npm ci --omit=dev --ignore-scripts --no-audit --no-fund
npm run verify:vps
sudo mkdir /opt/llm-valley
sudo cp -R . /opt/llm-valley/
sudo chmod 755 /opt/llm-valley
sudo install -m 644 deploy/vps/valley.service /etc/systemd/system/valley.service
sudo sh -c 'umask 077; set -C; printf "AI_TOWN_TOKEN=%s\n" "$(openssl rand -hex 32)" > /etc/llm-valley.env'
sudo systemctl daemon-reload
sudo systemctl enable --now valley
curl -fsS http://127.0.0.1:3180/api/health
```

应看到 `authRequired:true`、`running:false`。端口冲突时在 /etc/llm-valley.env 另起一行写 `VALLEY_PORT=3181`，重启服务并同步修改下文端口。启动失败查 `sudo journalctl -u valley -n 50`。

## 进入山谷

先在电脑上运行 `ssh -N -L 13180:127.0.0.1:3180 用户名@服务器地址`，保持窗口开启，浏览器访问 http://127.0.0.1:13180 。主菜单选「连接服务器」，地址留空（同源），令牌填服务器上用 `sudo cat /etc/llm-valley.env` 私下查看的 AI_TOWN_TOKEN 值。保存后选「快速体验」验证模拟存档。

手机长期使用建议用独立域名和 HTTPS。在域名已指向服务器、已安装 Caddy 的情况下，将下段加入 Caddyfile，替换域名，验证配置后重载 Caddy。浏览器直接打开该域名，按上一步连接。无需开放 3180。

```caddy
town.example.com {
    reverse_proxy 127.0.0.1:3180
}
```

令牌可管理全部存档和模型设置，浏览器会在本机保存它。只在可信设备使用，勿把令牌放进分享链接。事件流请求携带查询参数，反代和上游 CDN 不要记录完整 URL。网页、健康状态、生成的角色头像和场景快照可免令牌读取；有隐私要求时仅使用 SSH 隧道或私有网络。令牌泄露时替换环境文件中的值并重启服务。

## 备份和升级

先在游戏内保存并返回标题，再执行 `sudo systemctl stop valley`，检查日志确认没有保存错误。用 `sudo tar -C /var/lib/llm-valley -czf /root/valley-$(date +%Y%m%d-%H%M%S).tgz .` 备份整个数据目录，含存档、配置、生成素材和日志；另行妥善保管环境文件。备份可能包含模型密钥，不要公开上传。定期用 `sudo du -sh /var/lib/llm-valley/logs` 查看日志占用。

升级时先在新临时目录解包、安装依赖并通过测试。停服备份后把 /opt/llm-valley 改名留作回退，按首次安装步骤复制新目录和服务文件，保留原环境文件，再 daemon-reload、启动并检查健康状态和读档。若失败，停服换回原程序及服务文件；若已发生数据迁移，保留故障现场并将备份恢复至原数据目录后再启动。
