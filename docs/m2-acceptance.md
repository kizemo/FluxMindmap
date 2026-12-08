# M2 验收记录 · 文件读写 + 原生菜单 + 自动保存 + 最近文件

- 日期：2026-12-08
- 交付产物：`src-tauri\target\release\fluxmindmap.exe`（**3,502,592 B**，构建于 2026-12-08 18:25:54，免安装双击即用，交付版**不含**调试端口）
- 结论：**六项验收全部通过，`failed=0`**

## 1. 交付范围

M2 的四件事，本轮全部落地：

| 能力 | 形态 |
|---|---|
| 文件读写 | 保存 / 另存为 / 打开 `.json`，走系统原生「打开 / 保存」对话框（tauri-plugin-dialog） |
| 原生菜单 | 窗口菜单栏「文件 / 帮助」，菜单项与快捷键见下 |
| 自动保存 | 脏了以后每 30 秒静默写回当前文件 |
| 最近文件 | 最近打开/保存过的路径，面板可点；列表落盘在 `%APPDATA%\com.kizemo.fluxmindmap\recent.json` |

菜单结构（Win32 `GetMenu` 探针实测，非配置推断）：

```
文件 → 新建 Ctrl+N / 打开… Ctrl+O / 保存 Ctrl+S / 另存为… Ctrl+Shift+S / 最近文件 / 退出 Ctrl+Q
帮助 → 关于 FluxMindmap
```

## 2. 验收方式（两套互不重叠的取证）

| 通道 | 脚本 | 产物 |
|---|---|---|
| CDP 下发真实鼠标/键盘事件（验证版临时开调试端口） | `reports\cdp-verify-m2.cjs` | `reports\m2-verify.jsonl` |
| Win32 侧读窗口菜单结构 | `reports\probe-native-menu.ps1` | `reports\m2-menu.json` |
| Win32 侧向菜单项发 `WM_COMMAND`（等价于点击） | `reports\probe-menu-command.ps1` | `reports\m2-menu-command.json` |
| Win32 侧发真实键盘 `Ctrl+N`（交付版，无调试端口） | `reports\probe-menu-accel.ps1` | `reports\m2-accel-send.json` |
| M1 五项回归 | `reports\cdp-verify.cjs` | `reports\m1-verify-rerun.jsonl` |

## 3. 逐条结果

CDP 六项（原始输出见 `reports\m2-verify.jsonl`）：

| 项 | 判定 | 实测 |
|---|---|---|
| 1 保存落盘 | PASS | 返回=true，磁盘文件存在，根主题="FluxMindmap"，节点数=17 |
| 2 打开还原 | PASS | 界面根主题="M2 打开验证"，界面节点数=3（期望 "M2 打开验证"/3），当前路径=`...\tmp-m2-open.json` |
| 3 最近文件 | PASS | 条数=2，含打开项=true，含保存项=true，首位=`...\tmp-m2-open.json` |
| 4 脏标记 | PASS | 双击改字后根主题="M2 打开验证改"，`dirty=true` |
| 5 自动保存 | PASS | 不手动保存，文件主题自动变为="M2 打开验证改"，mtime 10:23:41.309Z → 10:24:00.116Z |
| 6 快捷键 Ctrl+N | PASS | 按下后根主题="新导图"，`dirty=true`，路径=null |

M1 回归（`reports\m1-verify-rerun.jsonl`，5/5 PASS）：导图已渲染（17 节点）/ 居中（偏差 0.1 px）/
左键拖动平移（位移 (120.0,-60.0)）/ 双击改字 / 折叠展开（17 → 13 → 17）。
视口高度从 M1 的 821 变成 **801**，因为多了 20px 原生菜单栏，属预期。

Win32 侧：

- 窗口确实带菜单：`hMenu` 非零，顶层 2 项（文件 / 帮助），子项标题与加速键如上。
- 菜单项能真正触发：向「新建」发 `WM_COMMAND` 后，窗口标题从 `未命名 — FluxMindmap`
  变成 `● 未命名 — FluxMindmap`（脏标记出现）—— 说明「菜单 → 菜单事件 → 前端动作 → 窗口标题」整条链路通。
- 交付版真实键盘：`SendKeys` 发 `Ctrl+N`，标题同样变成 `● 未命名 — FluxMindmap`，快捷键在交付版生效。

## 4. 过程中发现并修掉的真问题

1. **原生菜单的加速键在 WebView2 宿主里收不到。**
   焦点始终在 WebView2 子窗口上，父窗口菜单拿不到 `WM_KEYDOWN`，WebView2 自己还会吞掉
   Ctrl+N 这类浏览器级快捷键。实测：交付版发 `Ctrl+N`，窗口标题纹丝不动。
   修法：快捷键在 `src\main.ts` 的 `keydown` 里**再接一遍**（`Ctrl+N/O/S`、`Ctrl+Shift+S`），
   菜单项本身仍然保留加速键显示。改完 `Ctrl+N` 生效（上面第 6 项与 Win32 侧取证）。
2. **第一轮「最近文件」判红是判据自己的问题。** Node 的 `path.join` 在 Windows 上会把正斜杠
   归一化成反斜杠，脚本拿正斜杠去比反斜杠路径，必然不等。产品行为当时就是对的
   （最近文件首位就是刚打开的文件）。判据改成两边都归一化后通过。
3. **菜单栏占 20px 视口高度**，M1 回归里视口 821 → 801，预期内，不是布局回归。

## 5. 已验证 / 推断 / 未验证

**已验证（跑过检查）**

- M2 六项 CDP 验收、M1 五项回归，均 `failed=0`。
- 原生菜单真实挂载在窗口上（Win32 探针）、菜单项可触发（`WM_COMMAND`）、真实键盘 `Ctrl+N` 生效。
- 交付版冒烟：进程存活、窗口标题 `未命名 — FluxMindmap`、**9222 未监听**（调试端口已移除）。
- 最近文件落盘位置与内容实测：`%APPDATA%\com.kizemo.fluxmindmap\recent.json`。

**推断（没跑但有依据）**

- 「打开 / 另存为」的系统对话框本身可用：同一套 `tauri-plugin-dialog` 的 `save`/`open` 调用
  已被注册，且权限放行；只是**没有**真人点过原生对话框（CDP 点不了原生窗口）。
- 自动保存的 30 秒间隔可调：改 `src\main.ts` 的 `AUTOSAVE_INTERVAL` 即可。

**未验证**

- 真人手点的完整链路：系统对话框里选文件 → 打开 → 存盘（自动化用的是直接指定路径的测试钩子）。
- 窗口关闭时的「未保存提示」（本轮没做这个功能）。
- 高 DPI / 多显示器、副屏拖拽。
- NSIS 安装包（需联网下载 NSIS 与 WebView2 bootstrapper，本机 CDN 长连接不稳）。
- 大文件 / 大导图（几百节点以上）的读写与自动保存性能。

## 6. 相关文件

- 前端：`src\main.ts`（文件读写、菜单事件、脏标记、自动保存、最近文件面板、前端快捷键）、`src\style.css`（提示条与面板样式）
- Rust：`src-tauri\src\lib.rs`（4 个命令 + 原生菜单 + 菜单事件分发）、`src-tauri\Cargo.toml`（+`tauri-plugin-dialog`）、`src-tauri\capabilities\default.json`（+`dialog:allow-open`/`dialog:allow-save`/`core:window:allow-set-title`/`core:event:default`）
- 依赖：`@tauri-apps/api` 2.13.0、`@tauri-apps/plugin-dialog` 2.9.0
- 取证脚本：`reports\cdp-verify-m2.cjs`、`reports\probe-native-menu.ps1`、`reports\probe-menu-command.ps1`、`reports\probe-menu-accel.ps1`、`reports\cdp-verify-m2-accel.cjs`（最后一个只对带调试端口的构建有效）
- 交接台账：`docs\handoff-m2.md`
