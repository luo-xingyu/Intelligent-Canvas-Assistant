Unicode True
!cd ".."
!include "MUI2.nsh"
!ifndef VERSION
!error "Pass /DVERSION=<version> from VERSION"
!endif
Name "知课"
OutFile "dist/ZhiKe-Windows-x64-Setup.exe"
InstallDir "$LOCALAPPDATA\ZhiKe"
RequestExecutionLevel user
SetCompressor /SOLID lzma
VIProductVersion "${VERSION}.0"
VIAddVersionKey "ProductVersion" "${VERSION}"
VIAddVersionKey "FileVersion" "${VERSION}"
VIAddVersionKey "FileDescription" "ZhiKe"
VIAddVersionKey "LegalCopyright" "ZhiKe contributors"
!define REGKEY "Software\Microsoft\Windows\CurrentVersion\Uninstall\ZhiKe"
!insertmacro MUI_PAGE_WELCOME
!insertmacro MUI_PAGE_INSTFILES
!insertmacro MUI_PAGE_FINISH
!insertmacro MUI_UNPAGE_CONFIRM
!insertmacro MUI_UNPAGE_INSTFILES
!insertmacro MUI_LANGUAGE "SimpChinese"
!insertmacro MUI_LANGUAGE "English"

Section "ZhiKe"
 SetShellVarContext current
 SetOutPath "$INSTDIR"
 ; Extract first; never remove the working installation on a failed upgrade.
 SetOutPath "$INSTDIR\program.new"
 File /r "build/windows/*"
 SetOutPath "$INSTDIR"
 IfFileExists "$INSTDIR\program\VERSION" 0 activate
 ClearErrors
 Rename "$INSTDIR\program" "$INSTDIR\program.old"
 IfErrors busy
 activate:
 ClearErrors
 Rename "$INSTDIR\program.new" "$INSTDIR\program"
 IfErrors rollback
 RMDir /r "$INSTDIR\program.old"
 Goto shortcuts
 rollback:
 Rename "$INSTDIR\program.old" "$INSTDIR\program"
 busy:
 RMDir /r "$INSTDIR\program.new"
 MessageBox MB_OK "请退出知课和后台服务后重新安装。" /SD IDOK
 Abort
 shortcuts:
 SetOverwrite off
 File /oname=.env ".env.example"
 SetOverwrite on
 WriteUninstaller "$INSTDIR\Uninstall.exe"
 CreateShortcut "$DESKTOP\知课.lnk" "$INSTDIR\program\runtime\pythonw.exe" '"$INSTDIR\program\app.py" --open' "$INSTDIR\program\native\windows\ZhiKe.exe"
 CreateShortcut "$SMPROGRAMS\知课.lnk" "$INSTDIR\program\runtime\pythonw.exe" '"$INSTDIR\program\app.py" --open' "$INSTDIR\program\native\windows\ZhiKe.exe"
 WriteRegStr HKCU "${REGKEY}" "DisplayName" "知课 (ZhiKe)"
 WriteRegStr HKCU "${REGKEY}" "DisplayVersion" "${VERSION}"
 WriteRegStr HKCU "${REGKEY}" "InstallLocation" "$INSTDIR"
 WriteRegStr HKCU "${REGKEY}" "DisplayIcon" "$INSTDIR\program\native\windows\ZhiKe.exe"
 WriteRegStr HKCU "${REGKEY}" "UninstallString" '"$INSTDIR\Uninstall.exe"'
 WriteRegStr HKCU "${REGKEY}" "QuietUninstallString" '"$INSTDIR\Uninstall.exe" /S'
 WriteRegDWORD HKCU "${REGKEY}" "NoModify" 1
 WriteRegDWORD HKCU "${REGKEY}" "NoRepair" 1
SectionEnd

Section "Uninstall"
 SetShellVarContext current
 Delete "$DESKTOP\知课.lnk"
 Delete "$SMPROGRAMS\知课.lnk"
 Delete "$SMSTARTUP\ZhiKeCanvas.lnk"
 DeleteRegKey HKCU "${REGKEY}"
 RMDir /r "$INSTDIR\program"
 Delete "$INSTDIR\Uninstall.exe"
 RMDir "$INSTDIR"
SectionEnd
