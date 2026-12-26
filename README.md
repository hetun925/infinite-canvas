<p align="center">
  <img src="packages/workbench/public/logo.svg" width="96" alt="无限画布">
</p>

<h1 align="center">无限画布</h1>

<p align="center">本地优先的 AI 图片创作与节点式画布工作台</p>

无限画布把画布编排、图片与视频生成、参考图编辑、对话助手、提示词库和素材管理集中在同一个界面中。当前版本提供 Windows 桌面发行包、Docker 纯 Web 镜像、源码开发的 CLI 本地工作台，以及独立的文档站部署方式。

> [!NOTE]
> 本仓库是基于 [basketikun/infinite-canvas](https://github.com/basketikun/infinite-canvas) 定制开发的**桌面端版本**，支持作为独立桌面应用运行。二次开发与 PR 请保留原作者信息和前端页面标识。

> [!IMPORTANT]
> AI 生成使用你在界面中自行配置的模型渠道和 API Key。本项目不内置模型额度或共享凭据，也不会将渠道密钥写入画布导出文件和插件包。

## 核心功能

- **无限画布**：多项目画布，支持节点拖动与缩放、连线、框选、分组、小地图、撤销重做和作品导入导出。
- **AI 创作**：兼容 OpenAI 等协议的自定义渠道，支持文生图、图生图、参考图编辑、文本、音频和视频生成。
- **画布助手**：结合选中节点和上游节点进行对话与生成，并将结果写回画布。
- **MCP 与外部 Agent**：CLI 和桌面版本地服务提供 MCP 入口，可供外部 Agent 连接；桌面版的「设置 → Agent配置」会生成复用当前程序的配置。
- **插件系统**：内置插件管理和上传入口，也支持开发自定义节点、页面、布局和侧栏。
- **提示词库**：支持内置提示词来源、自定义 JSON 来源、定时更新和本地缓存。
- **本地优先**：CLI 和桌面版的数据保存在本机目录；纯 Web 与 Docker 版本的数据保存在访问者浏览器中。

完整功能说明见 [功能介绍](apps/docs/content/docs/overview/features.mdx)。

## 运行与部署

### Windows 桌面版

适合个人在本机使用，包含完整界面、本地服务、内置 MCP 配置和插件能力，无需单独启动 Python 或 HTTP 服务。

从 [GitHub Releases](https://github.com/hetun925/infinite-canvas/releases/latest) 下载对应架构的 Windows 发行包：

| 架构 | 免安装绿色版 (Portable ZIP) | Windows 安装包 (Setup EXE) |
| --- | --- | --- |
| Windows x64（64 位） | `infinite-canvas-Portable-1.1.2-win-x64.zip` | `infinite-canvas-Setup-1.1.2-x64.exe` |
| Windows x32（32 位） | `infinite-canvas-Portable-1.1.2-win-x32.zip` | `infinite-canvas-Setup-1.1.2-x32.exe` |

免安装绿色版完整解压后运行 `无限画布-win32-x64\无限画布.exe`（或 `无限画布-win32-x32\无限画布.exe`），请保留整个目录结构，不要只移动可执行文件。安装包支持桌面与开始菜单快捷方式、卸载与无损升级。作品默认保存在 `%USERPROFILE%\.infinite-canvas\workspace`，也可以在启动时通过 `--data-dir <目录>` 指定其他工作区。发行页面同时附带 `SHA256SUMS-v1.1.2.txt` 校验文件。

桌面版提供 Windows x64（Electron 45.8.2）与 x32（Electron 43.10.1）双架构发行包；源码方式可用 `node apps/desktop/build.mjs --arch all --zip` 构建，详见 [桌面版说明](apps/desktop/README.md)。

### Docker 纯 Web 版

镜像为纯静态 Web 版：由 Nginx 托管页面，作品、素材、渠道配置和生成记录保存在访问者浏览器中，不包含外部 Agent/MCP 本地服务。

已发布的多架构镜像支持 `linux/amd64` 和 `linux/arm64`：

```bash
docker pull ghcr.io/hetun925/infinite-canvas:v1.1.2
```

在当前仓库目录启动：

```bash
docker compose up -d
```

打开 `http://localhost:3000`。默认使用 `latest` 标签；需要固定版本时，可在 `docker-compose.yml` 中改为 `ghcr.io/hetun925/infinite-canvas:v1.1.2`。

首次打开后，在右上角「配置」中填写自己的模型渠道、Base URL 和 API Key，然后即可创作。纯 Web 版本由浏览器直接请求你配置的模型服务。

不使用 Compose 时也可以直接运行：

```bash
docker run -d --name infinite-canvas \
  -p 3000:3000 \
  --restart unless-stopped \
  ghcr.io/hetun925/infinite-canvas:latest
```

基于当前源码重新构建：

```bash
docker compose -f docker-compose.local.yml up -d --build
```

容器默认启用静态资源长期缓存、SPA 路由回退和基础安全响应头。可选的 GA4 与百度统计 ID 通过容器环境变量配置，默认不加载任何统计脚本。详细说明见 [Docker 部署](apps/docs/content/docs/overview/docker.mdx)。

### 源码开发与 CLI 本地工作台

需要 Node.js 22 或更高版本，以及 pnpm 12.6.0：

```bash
git clone https://github.com/hetun925/infinite-canvas.git
cd infinite-canvas
pnpm install --frozen-lockfile
pnpm dev
```

随后打开终端输出的地址，默认是 `http://127.0.0.1:17371`。本地工作区默认位于 `~/.infinite-canvas/workspace`。

其他常用入口：

```bash
# 启动 Electron 桌面窗口，与 CLI 共用同一本地服务和数据目录
pnpm dev:desktop

# 启动纯 Web 开发服务器，默认 http://localhost:3000
pnpm dev:web

# 构建 CLI 本地版与桌面版
pnpm build:cli
pnpm build:desktop

# 运行已构建的 CLI 本地版
pnpm --dir apps/cli start

# 构建纯 Web 静态产物
pnpm build:web
```

桌面版源码构建产物输出到 `apps/desktop/dist/`。如果当前网络无法直接下载 Electron 二进制，可在 Windows PowerShell 中设置镜像后再执行构建：

```powershell
$env:ELECTRON_MIRROR = "https://npmmirror.com/mirrors/electron/"
pnpm build:desktop
```

> [!WARNING]
> CLI 和桌面版本地服务没有登录保护，仅适合个人在本机使用。不要将本地服务直接暴露到局域网或公网；需要公开访问时请使用 Docker 或纯 Web 静态部署。

### 文档站

- 在线 Pages：<https://hetun925.github.io/infinite-canvas/>
- 本地开发：`pnpm dev:docs`
- 文档镜像：`ghcr.io/hetun925/infinite-canvas-docs:v1.1.2`

使用文档镜像：

```bash
docker compose -f apps/docs/docker-compose.yml up -d
```

默认端口为 `3001`。文档站构建与类型检查见 [文档项目配置](apps/docs/package.json)。

## 质量检查

```bash
pnpm check
pnpm build:web
pnpm build:cli
pnpm --filter docs build
```

`pnpm check` 会执行所有 workspace 的类型检查、共享包边界检查、插件 lint 和测试。当前版本已通过上述检查，并通过插件临时打包回归、桌面安装包结构检查和 Docker 实际运行验证。

## 项目结构

```text
apps/desktop/         Electron 桌面端与 Windows 打包脚本
apps/cli/             本地服务、CLI 与本地版界面
apps/web/             纯 Web 入口与生产构建配置
apps/docs/            独立文档站
packages/workbench/   画布、创作、资产、助手和客户端页面
packages/server/      本地存储、模型代理、插件与 MCP 服务
packages/shared/      跨端数据契约和画布纯逻辑
plugins/              内置与示例工作台插件
```

更多入口：

- [更新日志](CHANGELOG.md)
- [CLI 本地版说明](apps/cli/README.md)
- [安全策略](SECURITY.md)
- [待测试事项](apps/docs/content/docs/progress/pending-test.mdx)
- [待办事项](apps/docs/content/docs/progress/todo.mdx)

## 联系方式

项目定制二次开发需求可联系。

邮箱：[845259223@qq.com](mailto:845259223@qq.com)

## 赞助支持

本项目长期开放广告赞助合作，欢迎品牌 / 产品投放，你的支持是持续更新的动力！

有广告赞助意向请通过上方联系方式沟通。

## 隐私与许可证

本地版本的数据与模型凭据保存在本机工作区，纯 Web 版本的数据保存在浏览器；应用自身不会默认上传作品，也不会在未配置时加载第三方统计脚本。使用第三方模型服务或对象存储时，请同时查看对应服务的数据政策。

本项目使用 [MIT License](LICENSE)。
