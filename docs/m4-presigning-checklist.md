# M4 · 签名前检查清单（pre-signing checklist）

> **用途**：给代码签名（Authenticode）之前逐条过的检查表。
> **判定原则**：每条要么给出**本轮实测读数**，要么明确写「未做 / 待办」——不写「应该没问题」。
> **本轮实测日期**：2026-12-08。**被检产物**：`src-tauri\target\release\bundle\nsis\FluxMindmap_0.1.0_x64-setup.exe`。

---

## 0. 产物标识

| 项 | 实测读数 |
|---|---|
| 安装包路径 | `src-tauri\target\release\bundle\nsis\FluxMindmap_0.1.0_x64-setup.exe` |
| 安装包大小 | 1,298,696 B（1.24 MiB） |
| 安装包 SHA256 | `F8B5B902412567B9D2DE9B75F0E20395264251EB9A25B5D3A1844399CE7D96CD` |
| 安装包 mtime | 2026-12-08 20:36:53 |
| 安装包类型 | NSIS-3 Unicode，LZMA solid，压缩后 1,245,266 B / 解压后 3,624,322 B |
| 包内文件 | `fluxmindmap.exe`(3,512,832 B)、`uninstall.exe`、`$PLUGINSDIR\{System.dll, modern-wizard.bmp, nsDialogs.dll, nsis_tauri_utils.dll, StartMenu.dll, NSISdl.dll}` |
| 包内安装后的 exe SHA256 | `B0C2D38EC48DA4373EF095CC2C70029443176FA34649651161460970C631E2B5` |
| 包内无 `.pdb` | ✅ 已确认（无调试符号泄漏） |

> **注**：`src-tauri\target\release\fluxmindmap.exe` 的 SHA256 是 `8F62072DB1C4938AF92BEB66E626B8229425C7F2929453CE9EAEC0DA68E37AB5`，
> **与包内 payload 不同但字节数相同**——打包流程在 makensis 取样之后又改写了 release 目录里的 exe。
> 这是事实、不是缺陷。**判定交付物一致性的唯一准则是「安装出来的 exe == 安装包内那份」**，
> 见 `reports\m4-install-verify.ps1` 的 `installed-exe` 项（已用 7-Zip 抠包内 payload 比对，PASS）。

## 1. 版本号一致性

四处必须完全一致，否则升级链会断：

| 位置 | 实测 |
|---|---|
| `package.json` → `version` | 0.1.0 ✅ |
| `src-tauri\Cargo.toml` → `version` | 0.1.0 ✅ |
| `src-tauri\tauri.conf.json` → `version` | 0.1.0 ✅ |
| 安装后 exe → `FileVersion` / `ProductVersion` | 0.1.0 / 0.1.0 ✅ |

其余元数据：exe `CompanyName=kizemo`、`ProductName=FluxMindmap`（来自 Cargo.toml 的 authors/product）。
**待办（发布前）**：确认 `CompanyName` 用的是公司法定名称，而不是个人 ID。

## 2. 交付版洁净度（不能带调试后门）

| 检查 | 实测 | 结论 |
|---|---|---|
| 交付版是否监听 9222（CDP 调试端口） | 安装后的 exe 直接启动后 `Get-NetTCPConnection -LocalPort 9222` → 0 个监听 | ✅ 无调试端口 |
| 前端是否为 production 构建 | `vite build` 产物 `index-CpMBpEYs.js`(133,924 B) + `index-BO7lHTSy.css`(18,751 B)，无 sourcemap 文件 | ✅ |
| 是否依赖 dev server | 无（`frontendDist` 指向 `../dist`，交付包内嵌静态资源） | ✅ |
| 验收用的 `WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS` | 只在回归脚本的**进程环境变量**里临时注入，不写进任何配置或代码 | ✅ 交付版不受影响 |

## 3. 源码 / 路径 / 密钥泄漏

在 `dist\assets\*` 里扫开发机绝对路径与本地地址：

```
Select-String -Path dist\assets\*.js -Pattern 'F:\soft','C:\Users','localhost:1420','127.0.0.1'
→ hits = 0
```

✅ 未泄漏。**未做**：对安装包整体做一次字符串扫描（`strings` 类）以确认没有 `.map` 源文件与 pdb 路径；
本轮只做了前端产物级扫描 + 包内文件清单核对（清单里没有 `.map`/`.pdb`）。

## 4. 许可证与第三方声明

| 项 | 实测 |
|---|---|
| 内核 `vendor\mind-elixir` | `LICENSE` = **MIT License, Copyright (c) 2019 DjZhou** |
| 前端运行时依赖 | `@tauri-apps/api@^2`、`@tauri-apps/plugin-dialog@^2`（均为 MIT/Apache-2.0 系） |
| 内核代码改动 | **零改动**（vendor 目录原样保留，MIT 义务满足：保留版权声明与许可全文） |
| **未做** | 完整依赖树的许可证清单（`pnpm licenses list` 未跑）、`THIRD-PARTY-NOTICES` 文件（**当前不存在**）、安装器里的许可证展示页 |

> **发布前必须补**：把 `vendor\mind-elixir\LICENSE` 与各依赖的许可证汇总成 `THIRD-PARTY-NOTICES.txt`，
> 并打进安装包（NSIS 模板支持 `licenseFile`）。

## 5. 依赖与供应链

| 项 | 实测 |
|---|---|
| Tauri CLI | **2.12.0（devDependency，已 pin 死版本）**——刻意降级，原因见 §9 |
| 打包器 NSIS | 本机缓存 NSIS **3.11**（`C:\Users\Duanyi\AppData\Local\tauri\NSIS`），makensis 全程**零联网** |
| Rust 工具链 | stable-x86_64-pc-windows-msvc（`RUSTUP_HOME=C:\Users\Duanyi\.rustup`） |
| `pnpm audit` | **未做**（需联网查 advisory 数据库） |
| lockfile | `pnpm-lock.yaml` 已随 CLI 版本变更更新并入库 |

**未做（发布前建议）**：`cargo audit`、`pnpm audit --prod`；cargo 依赖树里有 `openssl`/`windows` 等间接依赖未逐个过 CVE。

## 6. 安装器行为验收

脚本：`reports\m4-install-verify.ps1` → 读数：`reports\m4-install-verify.jsonl`（**9 项全通过，failed=0**）。

| 项 | 读数 | 结论 |
|---|---|---|
| 安装器存在 | 1,298,006 B | ✅ |
| 静默安装退出码 | 0，装到 `C:\Users\Duanyi\AppData\Local\FluxMindmap` | ✅ |
| 安装出的 exe == 包内 payload | SHA256 逐字节一致 | ✅ |
| 开始菜单快捷方式 | `%APPDATA%\Microsoft\Windows\Start Menu\Programs\FluxMindmap.lnk` | ✅ |
| 卸载器存在 | `<installDir>\uninstall.exe` | ✅ |
| `.fmm` 注册表关联 | `HKCU\Software\Classes\.fmm` → progId `FluxMindmap Map` → open 命令 `"<installDir>\fluxmindmap.exe" "%1"` | ✅ |
| **双击 `.fmm` 真被打开** | 进程路径 = 安装目录 exe，窗口标题 = `tmp-m4-open.fmm — FluxMindmap`，pid 216268 | ✅ **M3 遗留唯一真机未验项，过** |
| 卸载 | 退出码 0；安装目录消失；**`.fmm` 扩展名键消失**；progid 键消失 | ✅ |
| 重装 | 退出码 0；exe SHA256 与首次安装**完全一致**；关联重新建立 | ✅ |

> `.fmm` 扩展名键在卸载后被清干净，是本轮用 `src-tauri\nsis-hooks.nsh` 的 `NSIS_HOOK_POSTUNINSTALL` 补的。
> 上游 Tauri 的 `APP_UNASSOCIATE` 只删 progid 键、只还原扩展名默认值，**不会删扩展名键**。

## 7. WebView2 运行时策略

| 项 | 实测 |
|---|---|
| `bundle.windows.nsis.webviewInstallMode` | **未在 `tauri.conf.json` 中设置** → 走 Tauri 默认值 |
| 包内是否含 WebView2 bootstrapper / 离线运行时 | **没有**（包内清单见 §0，只有 6 个 NSIS 插件）→ 实际行为 = `downloadBootstrapper` |
| 本机 WebView2 运行时 | 已存在（pv 158.0.4370.61），安装时**不会**触发下载 |
| 离线/无网机器安装 | **未验**：bootstrapper 需要联网下载 WebView2 运行时，弱网机器可能卡在安装阶段 |

> **决策建议（未实施，留给后续）**：若发布受众包含离线/内网机器，应把 `webviewInstallMode` 改成
> `embedBootstrapper`（包内塞 bootstrapper，装的时候再拉运行时）或 `off`（要求系统预装）。
> 这会**改变安装包体积与结构**，因此没有在 M4 顺手改——M4 的验收判据是「安装包与安装行为可复现」。

## 8. 签名本身（本项是当前唯一硬阻塞）

| 项 | 现状 |
|---|---|
| 代码签名证书 | **本机没有**。本轮交付的是**未签名**安装包 |
| 后果 | 用户从网上下载时，SmartScreen 会弹「Windows 已保护你的电脑 / 未知发布者」，需点「更多信息 → 仍要运行」 |
| UAC 提示 | 静默安装实测**无 UAC 弹窗**（默认 `currentUser` 模式，装到 `%LOCALAPPDATA%`，不需要管理员） |
| 签名要覆盖的对象 | ①安装包本体 `FluxMindmap_0.1.0_x64-setup.exe` ②包内 `fluxmindmap.exe` |
| Tauri 侧配置 | **未配置** `bundle.windows.certificateThumbprint` / `timestampUrl` / `digestAlgorithm` / `timestampAlgorithm` |

**拿到证书后的标准动作**：
1. 在 `tauri.conf.json` 填 `bundle.windows.certificateThumbprint` 等四项 → Tauri 会给包内二进制签名；
2. 对最终 setup.exe 再跑一次 `signtool sign /fd SHA256 /tr <timestampUrl> /td SHA256 /sha1 <thumb> setup.exe`；
3. 用 `signtool verify /pa /v setup.exe` 验证时间戳与链；
4. 回归跑一遍 `reports\m4-install-verify.ps1`（签名后文件哈希会变，验收脚本的 payload 比对仍成立）。

## 9. 构建环境的一处刻意降级（必读，影响复现）

| 项 | 值 | 原因 |
|---|---|---|
| `@tauri-apps/cli` | **2.12.0**（不是 2.13.0） | 2.13.0 要求 NSIS **3.13**，本机缓存只有 **3.11**；GitHub release 直连实测 ≈15 KB/s（20 s 只下了 308,434 B） |
| 本机 NSIS 缓存 | `C:\Users\Duanyi\AppData\Local\tauri\NSIS` = NSIS 3.11 | **刻意不覆盖**——同机其它项目（sigma-file-manager 等）依赖这份 3.11，顶掉会连累它们 |
| 打包是否联网 | **否**（makensis 直接用缓存 3.11） | 保持离线可复现 |

> **复现前提**：另一台机器要用 CLI 2.12.0 + NSIS 3.11（或让 2.13.0 能拿到 NSIS 3.13）。

## 10. 发布与回滚（尚未执行）

| 项 | 现状 |
|---|---|
| Git tag | **无** |
| GitHub Release | **无**（远端 `main` 已含 M4 收口提交 `e4f4d76`，M1–M4 代码与文档均已推送；**尚未打 tag、未建 Release**） |
| 自动更新 | **未接入** `tauri-updater`（`bundle.createUpdaterArtifacts` 未开），客户端无更新通道 |
| 回滚方案 | 卸载器可完整卸载（目录 + 注册表关联全清）；回滚旧版本＝先卸载再装旧包 |

## 11. 本清单**未覆盖**的项（发布前需另开一轮）

1. 第三方许可证汇总与安装器内展示（§4）
2. `pnpm audit` / `cargo audit` 供应链扫描（§5）
3. 离线/弱网机器安装路径（§7）
4. 代码签名与时间戳（§8）
5. GitHub Release 发布、tag、自动更新通道（§10）
6. 多台真机 / 多版本 Windows（Win10 1809+、Win11）矩阵验证——**本轮只在本机一台 Windows 上验过**
7. 大导图（几百节点以上）性能、高 DPI/多显示器适配、真人手点系统「打开/保存」对话框
