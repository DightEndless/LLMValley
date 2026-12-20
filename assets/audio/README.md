# 山谷拟音

随游戏分发本目录的 44 段 MP3 即可。浏览器从游戏资源路径加载音频，运行时不依赖 PV 工程或外部素材站。声音只反映当前查看的场景，重新打开前端不会补播离线期间的劳动。

## 实机触发

- 海滩在非雨天播放交错的浪声，非雪天白天偶尔有海鸥叫声与振翅。农场有鸡、当地时间 06:00–19:00、非雨雪时才有鸡叫。由「环境声场」控制。
- 农场和北区以风吹枝叶为底，森林鸟鸣更密，山地风更大，湖畔与水磨坊有流水。海湾镇白天有远处人声，周末集市或镇内节庆进行时更热闹。暖夜有虫声，冬夜与雪天安静。暴雨伴有间歇远雷，进屋听见隔窗雨和部分房间的炉火；矿洞不受地面天气影响。
- 锄地、播种、浇水、采收、伐木、采矿和加工由「动作音效」控制。取当前地图可见居民的动作接触帧，同一时间多人劳动最短间隔 360 毫秒，同类 800 毫秒（浇水 1 秒）。跳帧和切图错过的动作不会排队重放。
- 在当前地图看到居民拿起电话时，一通联络只响一次，接着是接通声。群聊、相邻回复不连响。仅在钓鱼动作的浮漂落水时触发水花。由「动作音效」控制。
- 手账和日记翻页、镇民卡片、衣柜试穿、图鉴收藏共用 210–340 毫秒的防连响间隔。摄影快门和新建山谷的启程短曲各自计时，都由「动作音效」控制。短曲只播放一次，不循环。
- [field-audio.ts](../../client/modules/audio/field-audio.ts) 管理解码和播放，[action-cues.ts](../../client/modules/character/action-cues.ts) 在动作时间线上判定触发。浏览器首次交互解锁后载入。单个素材不可用时保留程序化环境底声与动作提示。

## 来源与加工

下表外部音效在来源页标注 [CC0 1.0](https://creativecommons.org/publicdomain/zero/1.0/)。保留来源方便核对与重新剪辑。括号中是离线加工脚本使用的输入文件名，不需要把原素材包放进仓库。

| 成品 | 来源 |
| --- | --- |
| surf-1、surf-4 | jasinski 录制，qubodup 剪辑：[Beach Ocean Waves](https://opengameart.org/content/beach-ocean-waves)，第 1、4 段 FLAC（surf1.flac、surf4.flac） |
| gull-2、gull-7 | Rango Mango：[Solo Seagull Sound Effects](https://opengameart.org/content/solo-seagull-sound-effects)，Seagull Ambient 2、7（gull2.wav、gull7.wav）。上传者注明另有[原始视频来源](https://www.youtube.com/watch?v=Nm4gg6GBBcc&t=126s)与分享许可。 |
| wings | AntumDeluge / dave.des：[Large Wings Flap](https://opengameart.org/content/large-wings-flap) 的 FLAC（flap0.flac）；IENBA：[Bird Wings](https://freesound.org/people/IENBA/sounds/832945/)（wing.mp3）；craigsmith：[Bird Wings Flapping](https://freesound.org/people/craigsmith/sounds/479605/)（wing2.mp3）。三层分别表现空气、振翅和羽尖。 |
| bobber | alegemaate：[Water Splash](https://freesound.org/people/alegemaate/sounds/364700/)（364700.mp3）；Fission9：[Rock Splash](https://freesound.org/people/Fission9/sounds/583348/)（583348.mp3）。取短促落水声与水花尾部叠合。 |
| cluck | Breviceps：[Chicken clucking](https://freesound.org/people/Breviceps/sounds/456803/)（456803.mp3），截取开头短叫。 |
| ring、pickup | 项目脚本合成的马达振动、机械双响与按键接触声，无外部录音。 |

如需重做以上 9 段，Freesound 输入使用对应条目的高质量 MP3 预览。把上表原件按括号中的名字放在同一目录，在仓库根目录运行 `valley-python -X utf8 pv/v8/sound/prepare.py "素材目录"`。脚本裁切、滤波、微调速度、混合并写出 96 kbps MP3。

## 交互音与启程短曲

5 段 `ui-*.mp3` 使用 Kenney 的 [RPG Audio](https://kenney.nl/assets/rpg-audio)、[Casino Audio](https://kenney.nl/assets/casino-audio) 和 [Impact Sounds](https://kenney.nl/assets/impact-sounds)（均为 [CC0 1.0](https://creativecommons.org/publicdomain/zero/1.0/)）。下表列出原包中的 OGG 名称。短音经剪辑、滤波、变速与叠混，导出为 24 kHz 单声道 96 kbps MP3，合计约 22 KiB。

| 成品 | 组成 |
| --- | --- |
| ui-page | RPG Audio 的 bookFlip2 纸张摩擦与 bookOpen 的书页落下 |
| ui-card | Casino Audio 的 card-slide-5 滑动，约 85 毫秒后叠入 card-place-1 |
| ui-cloth | RPG Audio 的 cloth3 与 cloth1，保留衣料摩擦的双层起伏 |
| ui-collect | Casino Audio 的 card-place-3 与 Impact Sounds 的 impactWood_light_004、impactGlass_light_003 |
| ui-shutter | 本项目的 pickup、Impact Sounds 的 impactMetal_medium_002 和 impactWood_light_002、RPG Audio 的 bookOpen、Casino Audio 的 card-slide-2。模拟按键、回弹和出片。 |

`motif-valley.mp3` 为山谷五音短曲。钢琴采样：[VSCO 2 CE](https://github.com/sgossner/VSCO-2-CE/tree/SFZ) VSUpright1，录制者 Sam Gossner 与 Simon Dalzell，CC0 1.0。

## 劳动拟音

每类两种变化，文件名为 `work-动作-1.mp3` 和 `work-动作-2.mp3`。截取不同瞬间，按材质滤波、变速、错开叠混并收尾；24 kHz 单声道、96 kbps，14 段共约 84 KiB。

以下源素材均按 [CC0 1.0](https://creativecommons.org/publicdomain/zero/1.0/) 使用。OpenGameArt 录音经 zuujis-cc0 的 GitHub 镜像 [9](https://github.com/zuujis-cc0/opengameart-sound-effect-9)、[10](https://github.com/zuujis-cc0/opengameart-sound-effect-10)、[11](https://github.com/zuujis-cc0/opengameart-sound-effect-11)、[12](https://github.com/zuujis-cc0/opengameart-sound-effect-12)、[3](https://github.com/zuujis-cc0/opengameart-sound-effect-3)、[8](https://github.com/zuujis-cc0/opengameart-sound-effect-8) 获取。表中斜线表示分别用于第 1、2 版；impact 系列均为 Kenney [Impact Sounds](https://kenney.nl/assets/impact-sounds) 的 OGG，泥土和碎石分别是 TinyWorlds [Different Steps](https://opengameart.org/content/different-steps-on-wood-stone-leaves-gravel-and-mud) 的 mud02.ogg 和 gravel.ogg。

| 动作 | 原录音及剪辑 |
| --- | --- |
| water 浇水 | ezwa（qubodup 分享）[6 Short Water Splashes](https://opengameart.org/content/6-short-water-splashes) 的 water_splash-03.flac，叠入 rubberduck [40 CC0 Water, Splash, Slime SFX](https://opengameart.org/content/40-cc0-water-splash-slime-sfx) 的 loop_water_03.ogg 和 loop_rain.ogg 两处不同的水流和细雨 |
| plant 播种 | themightyglider [Sow Seeds](https://opengameart.org/content/sow-seeds) 的 sow_0.ogg（[原录音 CelesteVidal](https://freesound.org/people/CelesteVidal/sounds/501064/)），取前、后两段，叠入 impactWood_light_002 和 004 的轻点 |
| harvest 采收 | qubodup [20 Rustles](https://opengameart.org/content/20-rustles-dry-leaves) 的 rustle02.flac / rustle03.flac，叠入 cogitollc [Crunch Sounds: Cucumber](https://opengameart.org/content/crunch-sounds-cucumber) 的 crunch_4_0.ogg / crunch_1_0.ogg 和短促的泥土声 |
| hoe 锄地 | themightyglider [Shovel Sound](https://opengameart.org/content/shovel-sound) 的 shovel_0.ogg（[原录音 RavenWolfProds](https://freesound.org/people/RavenWolfProds/sounds/503672/)），叠入 impactSoft_heavy_001 和碎石的不同片段 |
| chop 伐木 | kheetor [Tree Chop Fall Thud](https://opengameart.org/content/tree-chop-fall-thud) 的 chop-tree-fall.ogg 只取首击，叠入 impactPlank_medium_000、Independent.nu（qubodup 分享）[35 Wooden Cracks](https://opengameart.org/content/35-wooden-crackshitsdestructions) 的 crack03.mp3.flac / crack04.mp3.flac |
| mine 采矿 | impactMining_001 / impactMining_004，叠入稍后滚落的碎石 |
| craft 加工 | impactPlank_medium_000、impactMetal_medium_002 与 impactWood_light_002 / impactWood_light_004，前后两次敲击 |

## 地域声场

15 段 `air-*.mp3` 共约 1.99 MiB。下列素材均为 [CC0 1.0](https://creativecommons.org/publicdomain/zero/1.0/)。来源索引：[Omarchy Ambient](https://github.com/funcoder/omarchy-ambient/blob/2686c861bff26bc7da55dd8e4e858f6d66d39a41/CREDITS.md)、[Rediom](https://github.com/72F-Studio/rediom-ambient/blob/main/CREDITS.md)（只用其中三项 CC0 录音）、[OpenGameArt 镜像](https://github.com/zuujis-cc0/opengameart-sound-effect-11/tree/main/loopable-dungeon-ambience)。下表时间从 GitHub 包中 OGG 文件的开头算起，drizzle 则从 Freesound 高品质 MP3 预览开头算起。

| 成品 | 录音来源 | 起点 / 成品秒数 |
| --- | --- | --- |
| leaves、ridge | Omarchy 的 wind，felix.blume [灌木风声](https://freesound.org/s/711106/) | 151 / 21、193 / 22 |
| brook | Omarchy 的 stream，IceVFX [流水](https://freesound.org/s/722875/) | 21 / 15 |
| dusk | Omarchy 的 crickets，felix.blume [夜虫](https://freesound.org/s/476672/) | 133 / 19 |
| drizzle（户外小雨） | FenrirFangs [雨棚下的小雨](https://freesound.org/people/FenrirFangs/sounds/231687/) 为主，叠入 nyoz [留尼汪岛林间落雨](https://freesound.org/people/nyoz/sounds/615747/)。分别滤波、收敛突出的近处水滴，等均方根后按 1:0.33 混合，首尾交叠 2 秒 | 4、33 / 24 |
| rain（户外暴雨） | Omarchy 的 rain，richwise [瓦顶细雨](https://freesound.org/s/466241/) | 42 / 18 |
| window | Omarchy 的 window，RutgerMuller [半扇窗前听雨](https://freesound.org/s/158689/) | 54 / 16 |
| thunder | Omarchy 的 storm，Sheyvan [雷雨](https://freesound.org/s/369547/)，取低频段 | 191 / 10 |
| bird-1、bird-3 | Omarchy 的 birds，felix.blume [林鸟](https://freesound.org/s/414098/) | 2.8 / 3.55、79.5 / 4.4 |
| bird-2、bird-4 | Rediom 的 forest，Magnesus [林鸟](https://freesound.org/s/723913/) | 0 / 2.9、14.5 / 4.2 |
| square | Rediom 的 study_room，alberto_cendra_woodman [图书馆人声](https://freesound.org/s/742477/)，低通后作远景 | 7 / 19 |
| hearth | Rediom 的 fireplace，NoOneIsReal [壁炉](https://freesound.org/s/387128/) | 30 / 18 |
| cave | JaggedStone [洞穴风声与滴水](https://opengameart.org/content/loopable-dungeon-ambience) | 29 / 24 |

全部为 24 kHz，双声道 80 kbps、单声道 56 kbps。鸟鸣和雷声作为单次采样，单独淡入淡出。其余 10 段按场景加载，离开后淡出并释放解码数据。替换循环时，按表中整数秒长度制作循环体，首尾用 1–2 秒等功率交叠，编码前在首端复制末尾 0.25 秒、尾端复制开头 0.25 秒。播放端从 0.25 秒处循环，避开编码边缘。
