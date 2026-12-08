# FluxMindmap

Windows 桌面思维导图应用。内核基于 [mind-elixir](https://github.com/ssshooter/mind-elixir-core) 6.0.3（MIT），外壳为 [Tauri 2](https://tauri.app)，界面跑在系统自带的 WebView2 里，产物是单个原生窗口，不依赖浏览器。

## 当前状态

`v0.1.0` 开发中。目标是把 mind-elixir-core 从「网页里的思维导图」做成「能双击打开、能存盘、能导出」的桌面软件。

**M1 已收口**：打包产物双击运行后能看到一张思维导图，能拖动、能双击改字、能折叠 —— 五项验收全部通过。
验收不是肉眼认字，是用 CDP 下发真实鼠标/键盘事件逐条判定，证据见 [`docs/m1-acceptance.md`](docs/m1-acceptance.md)。

**M2 已收口**：文件读写（`.json` 保存 / 打开）、原生菜单（文件 / 帮助）、自动保存、最近文件 —— 六项验收全部通过，
外加 M1 五项回归。证据见 [`docs/m2-acceptance.md`](docs/m2-acceptance.md)。

**M3 已收口**：导出 SVG / PNG / Markdown、图片插入（粘贴与拖入共用同一条链路）、`.fmm` 文件关联的命令行传递 —— 六项验收全部通过。
证据见 [`docs/m3-acceptance.md`](docs/m3-acceptance.md)。

已完成：

- Tauri 2 外壳与 `FluxMindmap` 应用图标（由 `logo.png` 生成 ico / icns / png 全套）
- mind-elixir 内核 vendor 进仓库，可按需直接改这个库
- 首屏示例导图、拖动平移、双击改字、折叠展开、撤销重做
- 文件读写：保存 / 另存为 / 打开 `.json`（系统原生对话框）
- 原生菜单：新建 / 打开 / 保存 / 另存为 / 最近文件 / 退出，以及帮助菜单
- 自动保存（30 秒静默写回）与最近文件面板
- 免安装可执行文件 `src-tauri/target/release/fluxmindmap.exe`（双击即用；该文件是本地构建产物，未入库，从源码按上面的命令自行构建）

尚未完成：

- 导出 PNG / SVG / Markdown
- 图片粘贴 / 拖入、`.json` 文件关联（双击直接打开）
- 关闭窗口时的未保存提示
- NSIS 安装包（打包需联网下载 NSIS 与 WebView2 bootstrapper，本机对 CDN 长连接不稳，暂缓）
- 安装包签名与自动更新

## 技术栈

| 层 | 选型 |
| --- | --- |
| 外壳 | Tauri 2（Rust） |
| 前端 | Vite 8 + TypeScript，原生 DOM，无框架 |
| 导图内核 | `vendor/mind-elixir`（mind-elixir-core 6.0.3 源码） |
| 渲染载体 | WebView2（Windows 10/11 自带） |

## 开发

需要 Node.js 20+、pnpm、Rust stable（含 MSVC 工具链）。

```bash
pnpm install          # 安装依赖
pnpm dev              # 只跑前端，浏览器里调试用
pnpm tauri dev        # 起桌面窗口（改前端热更新，改 Rust 需重启）
pnpm build            # 只构建前端产物到 dist/
pnpm tauri build      # 出安装包（NSIS）
```

只想要可执行文件、跳过安装器打包：

```bash
pnpm tauri build --no-bundle
# 产物：src-tauri/target/release/fluxmindmap.exe
```

## 目录结构

```
src/                  应用入口，创建 MindElixir 实例
vendor/mind-elixir/   导图内核源码（来自 mind-elixir-core 6.0.3，含 package.json）
src-tauri/            Rust 侧：窗口、配置、图标、能力声明
docs/                 设计文档与技术评估
logo.png              应用图标源图（1306 x 1306）
```

## 致谢

导图内核来自 [mind-elixir-core](https://github.com/ssshooter/mind-elixir-core)，MIT 许可，源码在 `vendor/mind-elixir/`。

## License

MIT，见 [LICENSE](LICENSE)。