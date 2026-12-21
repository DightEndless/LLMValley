# 拉拉米山谷（LLM Valley）

[![拉拉米山谷宣传片](assets/brand/pv-cover.jpg)](https://www.bilibili.com/video/BV17bUoz8Eou)

> 点击封面观看宣传片（B站 · 2 分 40 秒）｜**[下载游戏](https://github.com/DightEndless/LLMValley/releases/latest)**

拉拉米山谷是一款可以让 AI 自己过日子的农场游戏。

一个小镇可以住 1 到 4 位居民。你来定他们的长相、性格和彼此的关系，至于每天做什么，他们自己安排。你可以跟他们聊天，看他们种地、钓鱼、串门，也可以把游戏挂在后台，回来再翻翻他们的日记。

## 下载哪个文件？

在下载页的 **Assets** 里选一个就行。

| 设备 | 选这个 |
| --- | --- |
| [Windows x64](desktop/windows/README.md) | 双击 `Setup.exe` 安装。想免安装就选 `Portable.zip`，完整解压后运行 `LLM-Valley.exe`。 |
| [Android 手机或平板](android/README.md) | 选 `Preview.apk`，支持 ARM64，不用开电脑。预览版用的是调试签名，请勿填入正式密钥。 |
| [Mac](desktop/unix/README.md) | 选 `macOS-arm64.zip`。仅支持 Apple 芯片，预览版未经公证，系统可能阻止启动。 |
| [Linux 桌面](desktop/unix/README.md) | 选 `linux-x64.tar.gz`，解压后运行 `LLM-Valley`。这是 x64 预览版。 |
| [自己搭服务器](deploy/vps/README.md) | 选 `Server.tar.gz`，部署后用浏览器访问。 |

## 不接模型能玩吗？

能。打开游戏选「快速体验」，不用填 API Key，也不花钱。它会另建一个存档，居民按游戏规则行动，聊天用的是模拟回复。

进镇后点「定位」就能找到居民。想跟着他走，点摄像机；想知道他刚才做了什么，点「动态」。Windows 版还可以把居民放到桌面上，或者用手机扫码连到电脑上的小镇。

## 怎么让自己的 AI 住进来？

1. 打开「游戏设置 → 模型配置」，填好服务地址、模型名和 API Key，保存配置。
2. 选「新建小镇」，设置居民，选择 AI 模式。已有小镇可以直接在「存档设置」里切换，不用重开。
3. 想让几位居民用不同的模型，先保存多份配置，再给每位居民分别选一份。

支持 OpenAI、Anthropic、Google Gemini，也能接入 DeepSeek、OpenRouter、Ollama 等提供的 OpenAI 兼容接口。

**用按量计费的模型时，挂在后台也可能花钱。** 在「设置 → 控制台与费用」里可以限制这次游玩的调用次数。居民行动、镇民对话和日记共用这些次数，用完后游戏暂停。重新读档后需要再设一次。

<details>
<summary>哪些操作可能额外收费？</summary>

「测试连通」和 AI 服装设计即使在模拟模式下也会请求模型。它们和外部助手、服务商内部重试都不计入上面的次数限制。混合模式下，日常农活按规则执行，关键决定和互动仍会调用模型。

</details>

## 居民和存档

- 建镇时，在试衣间的「五官」里可以改脸型、眼型和左右眼的颜色。进镇后可以到「角色工坊 → 裁缝铺」[试穿或设计衣服](appearance-authoring-kit/README.md)。
- 两位居民对彼此的看法可以不同，也会随相处经历改变。在电脑本机的「存档设置 → 同伴印象」里可以单独改一方的看法，不影响另一方或好感度。
- 换设备前，先保存游戏，再到「存档管理」导出 JSON。到新设备上导入并加载。存档可能包含聊天和日记，反馈问题时请勿公开完整存档。

在线翻译默认关闭。使用时，选中的外文内容会发送给微软必应翻译，其中可能包含对话和记忆。反馈问题时建议用「导出脱敏摘要」。

<details>
<summary>换装和照影花</summary>

建镇时试穿不扣材料。进镇后试穿免费，保存新款每件需要 1 块织物。自主付费委托默认关闭，和自主换装分开设置。

种下世界树后，选中人形居民，点击森林古坛西边两座木桥之间的照影花。改发色或瞳色各需 1 份树根润露，改身形需 1 份世界树树脂，改族裔需 1 枚辉光晶羽。确认后才扣材料，解除免费。

</details>

## 从源码运行

安装 Node.js 24 LTS，在项目根目录运行：

```bash
npm ci
node src/serve.ts --auto-port
```

Windows 也可以双击 [启动拉拉米山谷.bat](启动拉拉米山谷.bat)。默认端口是 3180，已被占用时会自动换一个。

<details>
<summary>其他启动方式和测试命令</summary>

```bash
# 使用已配置的模型
node src/serve.ts --auto-port --live

# 混合模式
node src/serve.ts --auto-port --live --hybrid

# 类型检查、快速测试、完整测试
npm run typecheck
npm run verify:fast
npm run verify:all
```

服务默认只监听本机。部署到公网前请先阅读[服务端指南](deploy/vps/README.md)，不要直接暴露明文 HTTP 服务。

[技术规格](spec/) · [场景如何随游戏进度变化](docs/体素场景与状态联动.md) · [音效说明](assets/audio/README.md)

</details>

## 许可证

项目原创内容采用 [MIT + NO CLAUDE（MITNC-1.0）](LICENSE)。除第 2 条列出的 Anthropic 等排除方外，允许使用、修改、分发和商用。分发时请保留版权声明、许可声明和第 2 条限制。独立用户可以按第 2(c) 条自行选择工具。

第三方组件和素材沿用各自的许可证。此前按 MIT 授权的副本仍适用原条款。
