; Leaves the board and settings alone, but removes what the app registered with Windows.
!macro customUnInstall
  ${ifNot} ${isUpdated}
    DeleteRegValue HKCU "Software\Microsoft\Windows\CurrentVersion\Run" "Flowboard"
    DeleteRegValue HKCU "Software\Microsoft\Windows\CurrentVersion\Explorer\StartupApproved\Run" "Flowboard"
    DeleteRegKey HKCU "Software\Classes\CLSID\{6F1B7C52-3D0E-4B7A-9C41-5E2A8D90B3F7}"
  ${endIf}
!macroend
