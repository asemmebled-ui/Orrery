; Takes back what Orrery may have added for this person, when it is uninstalled. Updates keep it.
!macro customUnInstall
  ${ifNot} ${isUpdated}
    DeleteRegKey HKCU "Software\Classes\*\shell\Orrery"
    DeleteRegKey HKCU "Software\Classes\Directory\shell\Orrery"
    DeleteRegValue HKCU "Software\Microsoft\Windows\CurrentVersion\Run" "local.orrery.app"
    DeleteRegValue HKCU "Software\Microsoft\Windows\CurrentVersion\Explorer\StartupApproved\Run" "local.orrery.app"
  ${endIf}
!macroend
