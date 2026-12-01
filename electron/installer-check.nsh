; SmartSCADA NSIS 双版本隔离安装前环境检查脚本
; 检查 Windows 版本、磁盘空间、仅停止当前版本主程序与当前 $INSTDIR 内的后端进程

!macro stopScopedBackend
  ${If} "$INSTDIR" != ""
    System::Call 'kernel32::SetEnvironmentVariable(t "SCADA_INSTDIR", t "$INSTDIR")'
    nsExec::ExecToStack `powershell -NoProfile -NonInteractive -ExecutionPolicy Bypass -Command "$$dir = [IO.Path]::GetFullPath($$env:SCADA_INSTDIR).TrimEnd('\') + '\'; Get-CimInstance Win32_Process -Filter \"Name='scada-backend.exe'\" | Where-Object { $$_.ExecutablePath -and $$_.ExecutablePath.StartsWith($$dir, [StringComparison]::OrdinalIgnoreCase) } | ForEach-Object { Stop-Process -Id $$_.ProcessId -Force }"`
    Pop $0
    Pop $1
    Sleep 500
  ${EndIf}
!macroend

!macro customInit
  ; 检查 Windows 版本（需要 Win10+）
  ${IfNot} ${AtLeastWin10}
    MessageBox MB_OK|MB_ICONSTOP "${PRODUCT_NAME} 需要 Windows 10 或更高版本。$\n$\n当前系统版本不支持，请升级后再安装。"
    Abort
  ${EndIf}

  ; 检查磁盘空间（至少 500MB）
  ${GetRoot} "$INSTDIR" $0
  ${DriveSpace} "$0\" "/D=F /S=M" $1
  ${If} $1 < 500
    MessageBox MB_OK|MB_ICONSTOP "磁盘空间不足。$\n$\n${PRODUCT_NAME} 需要至少 500MB 可用空间，当前仅剩 $1MB。"
    Abort
  ${EndIf}

  ; 仅检查当前安装版本的客户端进程（绝不误杀另一版本）
  nsExec::ExecToStack 'cmd /c tasklist /FI "IMAGENAME eq ${APP_EXECUTABLE_FILENAME}" /FO csv | find /I "${APP_EXECUTABLE_FILENAME}"'
  Pop $0
  Pop $1
  ${If} $0 == 0
    MessageBox MB_YESNO|MB_ICONQUESTION "检测到 ${PRODUCT_NAME} 正在运行。$\n$\n安装需要先关闭 ${PRODUCT_NAME}。$\n是否自动关闭并继续安装？" IDYES killApp IDNO abortInstall
    killApp:
      ; 先尝试优雅关闭（taskkill 不带 /F）
      nsExec::ExecToStack 'cmd /c taskkill /IM "${APP_EXECUTABLE_FILENAME}"'
      Pop $0
      Sleep 2000
      ; 检查是否还在运行
      nsExec::ExecToStack 'cmd /c tasklist /FI "IMAGENAME eq ${APP_EXECUTABLE_FILENAME}" /FO csv | find /I "${APP_EXECUTABLE_FILENAME}"'
      Pop $0
      Pop $1
      ${If} $0 == 0
        ; 还在运行，强制关闭
        nsExec::ExecToStack 'cmd /c taskkill /IM "${APP_EXECUTABLE_FILENAME}" /F'
        Pop $0
        Sleep 1000
      ${EndIf}
      ; 仅停止 $INSTDIR 内的后端进程（绝不误杀另一版本的后端）
      !insertmacro stopScopedBackend
      Goto continueInstall
    abortInstall:
      Abort
    continueInstall:
  ${EndIf}

  ; 即使前端已关闭，也只清理仍驻留在当前 $INSTDIR 内的孤立后端进程
  !insertmacro stopScopedBackend
!macroend

!macro customInstallMode
  StrCpy $isForceCurrentInstall "1"
!macroend

!macro customHeader
  !define MUI_WELCOMEPAGE_TITLE "欢迎安装 ${PRODUCT_NAME}"
  !define MUI_WELCOMEPAGE_TEXT "${PRODUCT_NAME} - 工业数据采集与监控系统。$\n$\n支持 Modbus/OPC UA/MQTT/三菱MC/欧姆龙FINS 等多协议。$\n$\n安装前请确保：$\n  - Windows 10 或更高版本$\n  - 至少 500MB 可用磁盘空间$\n$\n点击下一步继续安装。"
!macroend
