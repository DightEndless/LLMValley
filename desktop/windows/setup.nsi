Unicode true
RequestExecutionLevel user
!include MUI2.nsh
!include x64.nsh
!ifdef TEST_ID
  !define APP "拉拉米山谷-${TEST_ID}"
  !define KEY "Software\LLMValleyTest\${TEST_ID}"
!else
  !define APP "拉拉米山谷"
  !define KEY "Software\Microsoft\Windows\CurrentVersion\Uninstall\LLMValley"
!endif
Name "${APP}"
OutFile "${OUTPUT}"
InstallDir "$LOCALAPPDATA\Programs\LLM-Valley"
SetCompressor /SOLID lzma
VIProductVersion "${VER}.0"
VIAddVersionKey "ProductName" "${APP}"
VIAddVersionKey "FileDescription" "${APP} 安装程序"
VIAddVersionKey "CompanyName" "陸空晴白"
VIAddVersionKey "LegalCopyright" "陸空晴白 · MITNC-1.0"
VIAddVersionKey "FileVersion" "${VER}"
!define MUI_ICON "${ICON}"
!define MUI_UNICON "${ICON}"
!define MUI_ABORTWARNING
!define MUI_WELCOMEFINISHPAGE_BITMAP "${__FILEDIR__}\welcome.bmp"
!define MUI_UNWELCOMEFINISHPAGE_BITMAP "${__FILEDIR__}\welcome.bmp"
!define MUI_WELCOMEPAGE_TITLE "安装拉拉米山谷  v${VER}"
!define MUI_WELCOMEPAGE_TEXT "将为当前用户安装游戏，并在开始菜单添加快捷方式。$\r$\n$\r$\n升级前请退出托盘中的游戏。存档与设置独立保存，卸载游戏不会删除它们。"
!insertmacro MUI_PAGE_WELCOME
!insertmacro MUI_PAGE_INSTFILES
!define MUI_FINISHPAGE_RUN "$INSTDIR\LLM-Valley.exe"
!insertmacro MUI_PAGE_FINISH
!insertmacro MUI_UNPAGE_CONFIRM
!insertmacro MUI_UNPAGE_INSTFILES
!insertmacro MUI_LANGUAGE "SimpChinese"

!macro idle
  System::Call 'kernel32::OpenMutexW(i 0x100000,i 0,w "Local\LaramieValley.Windows")p.r0'
  ${If} $0 != 0
    System::Call 'kernel32::CloseHandle(p r0)'
    MessageBox MB_OK|MB_ICONSTOP "请先在系统托盘中选择「保存并退出」。" /SD IDOK
    Abort
  ${EndIf}
!macroend

Function .onInit
  ${IfNot} ${RunningX64}
    MessageBox MB_OK "需要 64 位 Windows。" /SD IDOK
    Abort
  ${EndIf}
  ReadRegDWORD $0 HKLM "SOFTWARE\Microsoft\NET Framework Setup\NDP\v4\Full" "Release"
  ${If} $0 < 528040
    MessageBox MB_OK "请先安装 Microsoft .NET Framework 4.8。" /SD IDOK
    Abort
  ${EndIf}
  !insertmacro idle
FunctionEnd
Function un.onInit
  !insertmacro idle
FunctionEnd
Section
  !insertmacro idle
  SetOutPath "$INSTDIR"
  File /r "${ROOT}\LLM-Valley\*"
  WriteUninstaller "$INSTDIR\Uninstall.exe"
  CreateShortcut "$SMPROGRAMS\${APP}.lnk" "$INSTDIR\LLM-Valley.exe"
  WriteRegStr HKCU "${KEY}" "DisplayName" "${APP}"
  WriteRegStr HKCU "${KEY}" "DisplayVersion" "${VER}"
  WriteRegStr HKCU "${KEY}" "Publisher" "陸空晴白"
  WriteRegStr HKCU "${KEY}" "DisplayIcon" "$INSTDIR\LLM-Valley.exe"
  WriteRegStr HKCU "${KEY}" "UninstallString" '"$INSTDIR\Uninstall.exe"'
SectionEnd
Section "Uninstall"
  !insertmacro idle
  !include "${ROOT}\remove.nsh"
  Delete "$INSTDIR\Uninstall.exe"
  Delete "$SMPROGRAMS\${APP}.lnk"
  DeleteRegKey HKCU "${KEY}"
  RMDir "$INSTDIR"
SectionEnd
