# 记忆星图 · Memory Star Map

[![CI](https://github.com/abfdb/memory-star-map/actions/workflows/ci.yml/badge.svg)](https://github.com/abfdb/memory-star-map/actions/workflows/ci.yml)

**本地优先、可自托管的 AI 编程会话知识图谱可视化。**

记忆星图把一个本地图谱 JSON 渲染成可探索的星图：项目是星系，主题是星体，会话是证据。它可以作为独立 Web 应用运行，也可以作为 DSH 插件加载。当前版本包含完整的 C 方向可视化、合成演示数据、独立 Web 模式和 SpecStory 本地索引汇总工具；**会话采集、通用归一化与自动图谱构建尚未内置**。本仓库不包含作者的私有会话、私有归档生成器、私有项目预设或私有 QA 脚本；自己的图谱数据通过 `MEMORY_STAR_MAP_DATA` 提供。

本项目与 SpecStory, Inc. 无隶属或官方合作关系；SpecStory 是其权利人的商标。

[![记忆星图合成数据演示：探索星图、悬停关联与证据回溯](docs/media/demo-tour.gif)](docs/media/demo-tour.mp4)

> ▶ **[观看完整演示视频](docs/media/demo-tour.mp4)**（约 26 秒 · 1440×900 · 30 fps · H.264 · 无音频；GitHub 上点击动图或链接即可打开）。
>
> 动图与视频均由仓库内置的**合成演示数据**生成（`demo://synthetic`：4 个示例项目、12 个示例主题、4 段合成会话），**不包含任何真实会话**。录制时叠加了演示光标、分步字幕与片头/片尾，不代表隐私数据；详见 [演示素材](#演示素材)。

## 当前状态

- 本仓库提供 DSH 插件 `@local/agents-memory-space`、独立 Web 模式及其可视化内核。
- C 方向（天文馆）写实星图已实现：星场、多形态星系、缩放 LOD、10× 缩放/平移，以及按权重/命中消息数的双通道星体编码。
- C 详情关系边采用**严格按需显示**：空闲态不显示任何关系边；悬停星体才显示其一跳 ego-network 并在移出后淡出，选中星体后固定显示。边使用更细、更低对比的权重描边、更明显的曲线曲率和端点渐隐，聚焦时带柔光。C 概览核心星与详情星体均采用无描边环渲染；星系/星体档案头部不使用拟物高光球体头像。
- C 详情悬停采用**两阶段反馈**：指针进入星体先触发约 140ms 的瞬时亮度与光晕脉冲（不改变星体半径），停留超过约 150ms 的悬停意图阈值后，才以约 200ms 错峰淡入显示一跳 ego-network；移出后光晕回落，关联边约 340ms 内淡出。`prefers-reduced-motion` 下省略脉冲和延迟，直接显示关联。
- 时间轴筛选支持时间范围、相对时间窗口、时间基准与粒度切换，联动过滤会话、星体、关系边、搜索与详情，并把筛选状态写入 URL。
- 独立 Web 模式无需 DSH：只监听回环地址，自动选择可用端口并打开浏览器。
- README 顶部提供基于合成数据的演示短片：8.4 秒动图预览与约 26 秒完整 MP4，覆盖探索、下钻、悬停关联、证据回溯和时间轴联动。
- `npm run setup` 会解析、按固定 tag 克隆并校验提交的可选外部依赖 SpecStory CLI（清单在 `dependencies.json`）；也可以复用已安装的二进制。
- `npm run specstory:index` 会以本地-only 参数刷新 SpecStory 的会话索引，并输出按 Agent 汇总的会话数与项目数；不会登录或同步云端。
- **下一步仍在接入**：把 SpecStory 本地索引中的会话归一化并自动构建图谱、增量更新、DSH 原生会话适配器、后台监听与 UI 同步状态。当前 `npm run specstory:index` 只做本地索引汇总；星图展示可直接使用合成演示数据或自备图谱 JSON。

## 快速开始

前置：**Node.js 22.13+**。DSH 仅在使用插件入口时需要，要求 DSH 0.4.0-rc.1+（插件清单声明 `^0.4.0-rc.1`）。核心的构建、启动和单元测试不需要 SpecStory、Go 或网络。

```powershell
git clone https://github.com/abfdb/memory-star-map.git
cd memory-star-map

npm run build       # 构建 C 方向页面；无本地图谱时使用合成演示数据
npm start           # 独立 Web 模式：启动本地 HTTP 服务并在浏览器打开
npm test            # 依赖解析、本地索引读取与独立服务的单元测试
```

本项目没有 npm 运行时依赖，不需要执行 `npm install`。

没有 `prototypes/data.json` 时，`npm run build` 会自动回退到 `prototypes/demo-data.json`，所以第一次 clone 就可以看到完整星图。要展示自己的数据，请准备同结构的 JSON 并通过 `MEMORY_STAR_MAP_DATA` 指定，详见 [配置与数据边界](#配置与数据边界)。

### 可选：安装 SpecStory CLI

只有在使用 `npm run specstory:index` 或后续本地归档流程时才需要 SpecStory CLI：

```powershell
npm run setup
```

查找顺序：

1. 环境变量 `MEMORY_STAR_MAP_SPECSTORY` 或 `SPECSTORY_BIN` 指定的可执行文件；
2. `.deps/bin/specstory(.exe)`（由本项目构建）；
3. `tools/specstory(.exe)`（兼容旧式本地安装）；
4. 系统安装位置与 `PATH` 中的 `specstory`。

如果都没有，`npm run setup` 会使用 `dependencies.json` 中固定的仓库地址、tag 和 commit，浅克隆 SpecStory 源码到 `.deps/specstory`，在 `specstory-cli/` 中用 Go 构建，并把可执行文件放到 `.deps/bin/`。此时需要 Git、**Go 1.27.3+** 和网络；克隆后会校验 `HEAD` 与清单中的 commit 一致。`.deps/` 与 `tools/` 均不入库；项目不会内置第三方源码或二进制。

```powershell
npm run deps:check      # 查看 SpecStory CLI 是否已就绪
npm run specstory:index # 刷新并汇总本地 SpecStory 索引（不生成星图）
```

`npm run specstory:index` 不登录云端、不使用分析，也不会上传会话内容。

## 独立 Web 模式（无需 DSH）

```powershell
npm start
npm start -- --no-open          # 只启动服务并打印 URL
npm start -- --port 4317        # 优先使用该端口；占用时自动换一个可用端口
```

`npm start` 会先构建当前页面，再启动仅绑定 `127.0.0.1` 的本地 HTTP 服务，自动选择可用端口，并在默认浏览器打开 `/?embed=1`。页面与 DSH 插件内嵌的 C 方向星图来自同一份构建产物；时间轴、搜索、下钻、详情阅读和 WebGL 降级均可使用。`--no-build` 可跳过构建。该服务不会监听局域网或公网地址。

## 时间轴筛选

C 方向星图顶部的时间轴可用于筛选会话时间：

- **快捷窗口**：全部、近 7 天、近 30 天、近 90 天。
- **绝对范围**：选择起止日期，或在直方图上按住并拖动刷选日期范围。
- **时间基准**：按“开始时间”或“最近更新”计算会话所属时间。
- **时间粒度**：直方图按日、周或月聚合。
- **联动范围**：会话、搜索、星体、关系边、星系列表和详情都使用过滤后的视图；重置后恢复全量。
- **可分享状态**：URL 会保留 `timeFrom`、`timeTo`、`timeBasis`、`timeGrain` 参数，刷新后还原筛选。

时间筛选是当前视图的过滤：星体的长期权重与统计字段沿用构建时的全量值，不会按范围内重新训练或重算。

## 演示素材

- [demo-tour.mp4](docs/media/demo-tour.mp4)：约 26 秒的完整使用演示，1440×900、30 fps、H.264、无音频。
- [demo-tour.gif](docs/media/demo-tour.gif)：README 内联的 8.4 秒核心交互预览，960×600。
- [demo-tour-poster.jpg](docs/media/demo-tour-poster.jpg)：海报帧，可作视频缩略图或社交预览。
- [demo-overview.png](docs/demo-overview.png)：未叠加演示控件的静态总览样张。

GitHub 的 Markdown 渲染器不会内联播放仓库内的 MP4，因此这里用可自动循环的动图作为 README 预览，并链接到完整视频；支持原生 `<video>` 的宿主可以直接使用同一个 MP4。

这些素材由 [render-demo.mjs](scripts/render-demo.mjs) 通过 `npm run demo:render` 生成。脚本需要 Microsoft Edge 或 Google Chrome，以及 `ffmpeg`；可用 `EDGE_PATH`、`CHROME_PATH` 或 `FFMPEG_BIN` 显式指定路径。脚本的图谱数据只读取 [demo-data.json](prototypes/demo-data.json)，在构建后与运行时都校验 `demo://synthetic` 来源，编码后还会扫描产物中的本机路径与用户名。录制结束后会恢复之前已构建的页面，不会修改原始会话或本地归档。

合成数据说明原文：*“内置演示数据：不含任何真实会话；运行本地同步后将替换为你的知识图谱。”*

## 作为 DSH 插件使用

1. 执行 `npm run build`（应先生成 `prototypes/directions/direction-c.html`）。
2. 在 DSH 中打开 **Plugins → Add plugin**，选择本仓库根目录（包含 `package.json` 的目录），安装并启用。
3. 点击左侧栏「记忆星图」；主面板加载 C 方向星图，独立页面路径为 `/agents-memory-space/`。路由要求当前 DSH 登录凭据。

`?embed=1` 会隐藏原型标记与原型说明，主面板的 iframe 使用这一模式。插件包名目前为 `@local/agents-memory-space`，从本地路径安装即可，不通过 npm 发布。

## 直接打开（不经过 DSH）

构建后打开：

- `prototypes/directions/direction-c.html`（推荐的 C 方向）
- `prototypes/layered-galaxy.html`（基础原型）

操作：滚轮缩放（最高 10×）；拖拽旋转；**Shift+拖拽** 或 **中键拖拽** 平移；点击星系/星体下钻；右键点击星系复位。加 `?nowebgl=1` 可验证 WebGL 降级。

## 配置与数据边界

| 名称 | 用途 |
| --- | --- |
| `MEMORY_STAR_MAP_SPECSTORY` / `SPECSTORY_BIN` | 指定已安装的 SpecStory CLI 可执行文件 |
| `MEMORY_STAR_MAP_DATA` | 构建时指定图谱 JSON；未设置时依次尝试 `prototypes/data.json`、`prototypes/demo-data.json` |
| `dependencies.json` | 外部开源依赖的仓库、固定提交、上游许可证、构建目录与二进制名称 |

公开仓库不内置自动采集或通用图谱构建器，也不包含与作者本地环境绑定的生成器、QA 脚本或项目预设。`prototypes/demo-data.json` 是当前数据契约的完整示例；要展示自己的会话，请在本地生成同结构的 JSON（包含 `meta`、`groups`、`stars`、`edges`、`docs`、`sessions`、`sessionNodes`），然后放到 `prototypes/data.json` 或通过 `MEMORY_STAR_MAP_DATA` 指定。真实数据文件默认被 `.gitignore` 排除。

隐私边界：

- 默认只使用本地文件和本机命令行；不会自动登录 SpecStory Cloud，也不会调用云端接口。
- 请不要提交真实会话、凭据、本地绝对路径或私有截图。`prototypes/data.json`、本地归档目录、`.deps/`、`tools/` 和常见环境变量/凭据文件名已在 `.gitignore` 中排除。
- 不要把凭据写入仓库。需要代理或自定义环境时，用本机环境变量或未入库的配置。
- SpecStory CLI 的云同步与产品分析是上游功能；本项目不调用 `specstory login`，并应在调用上游命令时始终使用本地-only 参数（例如 `reindex --no-usage-analytics --no-version-check`）。

## 目录

- `package.json`、`cordis.patch.yml`、`index.js`、`client.js`：DSH 插件清单、Host 认证路由和侧栏/主面板入口。
- `prototypes/`：C 方向交互星图的源文件、模板、构建脚本和合成演示数据。
- `prototypes/build-layered.mjs`、`prototypes/directions/build-directions.mjs`：构建单文件页面。
- `scripts/standalone.mjs`、`scripts/lib/standalone.mjs`：独立 Web 模式的启动器、回环地址绑定、端口选择和静态服务。
- `scripts/render-demo.mjs`：从合成演示数据录制 README 动图、完整 MP4 与海报帧；运行时校验合成数据来源并恢复已有构建。
- `scripts/bootstrap.mjs`、`scripts/lib/specstory.mjs`：外部依赖解析与自动 clone/build。
- `dependencies.json`：固定版本的外部开源依赖清单。
- `tests/`：不依赖真实会话数据的自动化测试。
- `docs/architecture.md`：本地优先架构与尚待接入的会话/图谱流水线。
- `.github/workflows/ci.yml`：Windows/Linux 上的 Node 22.13 与 24 构建和测试。

## 构建与验证

```powershell
npm run build
npm test
npm run demo:render   # 可选：重新录制 README 演示素材，需要 Edge/Chrome 与 ffmpeg
```

CI 会在 Linux 和 Windows 上，用 Node 22.13 与 Node 24 运行构建和测试。私有数据的视觉回归脚本不随本仓库发布；公开测试覆盖依赖解析、本地索引汇总、独立服务与构建流程。

## 贡献与安全

欢迎提交 issue 和 pull request。开始之前请阅读 [CONTRIBUTING.md](CONTRIBUTING.md)；安全问题请按 [SECURITY.md](SECURITY.md) 中的方式私下报告。请在提交、测试夹具和截图中使用合成数据，并确保没有真实会话、凭据或个人路径。

## 许可证与第三方项目

本项目以 [Apache License 2.0](LICENSE) 发布。可选依赖 SpecStory CLI 同样以 Apache-2.0 发布，但它是独立的上游项目，不在本仓库内分发；使用或再分发其构建产物时请遵守上游许可证并保留署名。详见 [NOTICE](NOTICE)。

## 路线图

1. 从 SpecStory 本地索引读取已发现的全部会话，归一化项目、时间、会话正文与来源，并生成图谱数据。
2. 增量更新：按会话 ID 与内容指纹跳过未变化会话；支持启动补扫、监听与定时复核。
3. 提供稳定的本地会话 Provider / Connector 接口。
4. 在插件内显示同步状态、来源、排除规则、上次更新时间与错误，而不是依赖手动执行命令。
5. 在真实桌面 GPU 上做性能校准，并补充可移植的合成数据浏览器测试。
