; The portable program: unpacks Orrery to a temporary folder, runs it, and clears the folder afterwards.
; Started again meanwhile, it never touches that folder. It only wakes the copy that is running.
Unicode true
ManifestDPIAware true
RequestExecutionLevel user
SilentInstall silent
SetCompress off
!include LogicLib.nsh
!include FileFunc.nsh

Name "Orrery"
OutFile "${OUT}"
Icon "${ICON}"
VIProductVersion "${VERSION}.0"
VIAddVersionKey "ProductName" "Orrery"
VIAddVersionKey "FileDescription" "Orrery, portable"
VIAddVersionKey "FileVersion" "${VERSION}"
VIAddVersionKey "ProductVersion" "${VERSION}"
VIAddVersionKey "LegalCopyright" "See the licences folder inside"

Section
  InitPluginsDir
  StrCpy $INSTDIR "$TEMP\Orrery-portable-${BUILD}"
  ${GetParameters} $R0
  System::Call 'kernel32::SetEnvironmentVariable(t "PORTABLE_EXECUTABLE_FILE", t "$EXEPATH")'
  StrCpy $R1 0

  again:
  ; Windows lets go of this name by itself when the launcher ends, even after a crash.
  System::Call 'kernel32::CreateMutex(p 0, i 0, t "Local\Orrery-portable-${BUILD}") p .r1 ?e'
  Pop $0
  ${If} $0 = 183
    System::Call 'kernel32::CloseHandle(p r1)'
    ${If} ${FileExists} "$INSTDIR\ready"
      Exec '"$INSTDIR\Orrery.exe" $R0'
      SetErrorLevel 0
      Quit
    ${EndIf}
    ; Another copy is unpacking, or tidying up. Wait for it, for at most three minutes.
    IntOp $R1 $R1 + 1
    ${If} $R1 > 720
      Quit
    ${EndIf}
    Sleep 250
    Goto again
  ${EndIf}

  Banner::show "Orrery is getting ready"
  RMDir /r "$INSTDIR"
  SetOutPath "$PLUGINSDIR"
  File "${SEVEN}\7z.exe"
  File "${SEVEN}\7z.dll"
  File "/oname=app.7z" "${PACKAGE}"
  nsExec::Exec '"$PLUGINSDIR\7z.exe" x "$PLUGINSDIR\app.7z" "-o$INSTDIR" -y -aoa'
  Pop $0
  Delete "$PLUGINSDIR\app.7z"
  ${If} $0 != 0
    Banner::destroy
    RMDir /r "$INSTDIR"
    MessageBox MB_OK|MB_ICONEXCLAMATION "Orrery could not unpack itself. It needs about 1.2 GB of free space on the drive that holds $TEMP."
    SetErrorLevel 1
    Quit
  ${EndIf}
  FileOpen $1 "$INSTDIR\ready" w
  FileClose $1
  Banner::destroy

  SetOutPath "$EXEDIR"
  ExecWait '"$INSTDIR\Orrery.exe" $R0' $0
  ; An impatient second launch can start the program a moment before this one does. Then ours ends at once
  ; while theirs goes on, so the folder is cleared only when nobody is using it. Windows refuses to open a
  ; running program for writing.
  inuse:
  ClearErrors
  FileOpen $1 "$INSTDIR\Orrery.exe" a
  ${If} ${Errors}
    ${If} ${FileExists} "$INSTDIR\Orrery.exe"
      Sleep 1000
      Goto inuse
    ${EndIf}
  ${Else}
    FileClose $1
  ${EndIf}
  ; From here on, a new launch waits for the folder to be gone and then starts afresh.
  Delete "$INSTDIR\ready"
  ; One that looked just before may still be starting it.
  Sleep 1500
  ClearErrors
  FileOpen $1 "$INSTDIR\Orrery.exe" a
  ${If} ${Errors}
    ${If} ${FileExists} "$INSTDIR\Orrery.exe"
      FileOpen $1 "$INSTDIR\ready" w
      FileClose $1
      Goto inuse
    ${EndIf}
  ${Else}
    FileClose $1
  ${EndIf}
  RMDir /r "$INSTDIR"
  SetErrorLevel $0
SectionEnd
