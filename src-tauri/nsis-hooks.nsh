; FluxMindmap · NSIS 卸载钩子
;
; 背景（真机实测，见 docs/m4-acceptance.md）：
;   Tauri 卸载段调用 APP_UNASSOCIATE，它做两件事：
;     1) 把 .fmm 的默认值还原成安装前存下的备份值（值名 "<FILECLASS>_backup"）
;     2) 删掉 progid 键 Software\Classes\FluxMindmap Map
;   但它**不会删掉扩展名键** Software\Classes\.fmm。
;   于是卸载后 .fmm 仍留在注册表里，双击 .fmm 会报「没有应用关联」。
;
; 这里在卸载**之后**（POSTUNINSTALL）补刀。
; 判据 = APP_UNASSOCIATE 还原后的**默认值**（$1）；备份值（$0）作兜底：
;   - 值为空                 → 关联已无主（安装前 .fmm 本来就没有归属）→ 整个 .fmm 键删掉
;   - 值为 "FluxMindmap Map" → 是**我们自己**留下的 → 程序已被卸载 → 整个 .fmm 键删掉
;   - 值为别的 progid        → 属于别的程序 → 只删残留的备份值，保留还原后的归属
;
; 为什么不能只看备份值（第一版就是这么写的，真机复现失败）：
;   第一版判据 = 「备份值为空 ⇒ 删整个键；非空 ⇒ 只删备份值」。
;   但「装→卸→装→卸」时，第二次安装备份的是**上一个安装留下的默认值** "FluxMindmap Map"，
;   备份值非空 ⇒ 被误判成「这是别人的关联」⇒ .fmm 键残留 ⇒ 卸载后 .fmm 仍指向已卸载的程序。
;   真机读数：第二轮验收 9 项里 uninstall 判红（assocKeyRemoved=false）。
;
; 【M6 变更 · installMode 改为 perMachine】
;   注册表上下文不再写死 HKCU，改用 NSIS 原生根键 **SHELL_CONTEXT**。
;   它的取值由 SetShellVarContext 决定：
;     - currentUser → SetShellVarContext current → SHELL_CONTEXT = HKCU
;     - perMachine → SetShellVarContext all    → SHELL_CONTEXT = HKLM
;   Tauri 侧的文件关联宏（FileAssociation.nsh 的 APP_ASSOCIATE / APP_UNASSOCIATE）
;   用的正是同一个 SHELL_CONTEXT 根键，所以这里必须用同一个，
;   否则会出现「关联写在 HKLM、卸载钩子去 HKCU 找」的错位 ⇒ .fmm 键必然残留。
;   （M5 实测：currentUser 下 .fmm 关联落在 HKCU\Software\Classes\.fmm。）
;
; 只用最基础的 NSIS 指令（不用 LogicLib 的 ${If}），减少对 NSIS include 发行版的依赖。

!macro NSIS_HOOK_POSTUNINSTALL
  ; $1 = APP_UNASSOCIATE 还原后的 .fmm 默认值；$0 = 它留下的备份值
  ReadRegStr $1 SHELL_CONTEXT "Software\Classes\.fmm" ""
  ReadRegStr $0 SHELL_CONTEXT "Software\Classes\.fmm" "FluxMindmap Map_backup"
  StrCmp $1 "" fm_m4_fallback
  StrCmp $1 "FluxMindmap Map" fm_m4_del_key
  Goto fm_m4_del_value
  fm_m4_fallback:
  ; 默认值读不到或为空：再用备份值判一次
  StrCmp $0 "" fm_m4_del_key
  StrCmp $0 "FluxMindmap Map" fm_m4_del_key
  fm_m4_del_value:
  ; 还原后归属别的程序：只清掉残留的备份值，保留它
  DeleteRegValue SHELL_CONTEXT "Software\Classes\.fmm" "FluxMindmap Map_backup"
  Goto fm_m4_assoc_done
  fm_m4_del_key:
  DeleteRegKey SHELL_CONTEXT "Software\Classes\.fmm"
  fm_m4_assoc_done:
!macroend
