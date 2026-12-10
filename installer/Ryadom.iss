#define MyAppName "BesideBox"
#ifndef MyAppVersion
  #define MyAppVersion "0.8.10"
#endif
#ifndef MySource
  #define MySource "..\dist\BesideBox-Windows-0.8.10.exe"
#endif
#ifndef MyIcon
  #define MyIcon "..\.build\ryadom.ico"
#endif
#ifndef MyOutputDir
  #define MyOutputDir "..\dist"
#endif

[Setup]
AppId={{BE359F6F-2E49-44CA-96CA-A43D523B6464}
AppName={#MyAppName}
AppVersion={#MyAppVersion}
AppVerName={#MyAppName} {#MyAppVersion}
AppPublisher=BesideBox
AppPublisherURL=https://github.com/Eugene-doc/ryadom
AppSupportURL=https://github.com/Eugene-doc/ryadom
DefaultDirName={localappdata}\Programs\BesideBox
DefaultGroupName=BesideBox
DisableProgramGroupPage=yes
DisableWelcomePage=no
PrivilegesRequired=lowest
ArchitecturesAllowed=x64
ArchitecturesInstallIn64BitMode=x64
MinVersion=10.0
OutputDir={#MyOutputDir}
OutputBaseFilename=BesideBox-Setup-{#MyAppVersion}
SetupIconFile={#MyIcon}
UninstallDisplayIcon={app}\BesideBox.exe
UninstallDisplayName={#MyAppName}
VersionInfoVersion={#MyAppVersion}
VersionInfoCompany=BesideBox
VersionInfoDescription=BesideBox — установщик
VersionInfoProductName={#MyAppName}
Compression=lzma2/ultra64
SolidCompression=yes
WizardStyle=modern
UsePreviousAppDir=no
UsePreviousTasks=yes
SetupLogging=yes
CloseApplications=yes
CloseApplicationsFilter=Ryadom.exe,BesideBox.exe
RestartApplications=no
ShowLanguageDialog=no
DirExistsWarning=no

[Languages]
Name: "russian"; MessagesFile: "compiler:Languages\Russian.isl"

[Tasks]
Name: "desktopicon"; Description: "Создать ярлык на рабочем столе"; GroupDescription: "Ярлыки:"; Flags: checkedonce
Name: "autostart"; Description: "Запускать BesideBox при входе в Windows (в трее)"; GroupDescription: "Автозапуск:"; Flags: unchecked
Name: "firewall"; Description: "Добавить правила брандмауэра Windows (один раз, потребуется подтверждение администратора)"; GroupDescription: "Сеть:"; Flags: checkedonce

[InstallDelete]
Type: filesandordirs; Name: "{localappdata}\Programs\Ryadom"
Type: files; Name: "{group}\Рядом.lnk"
Type: files; Name: "{group}\Удалить Рядом.lnk"
Type: files; Name: "{autodesktop}\Рядом.lnk"

[Files]
Source: "{#MySource}"; DestDir: "{app}"; DestName: "BesideBox.exe"; Flags: ignoreversion

[Icons]
Name: "{group}\BesideBox"; Filename: "{app}\BesideBox.exe"; WorkingDir: "{app}"
Name: "{group}\Удалить BesideBox"; Filename: "{uninstallexe}"
Name: "{autodesktop}\BesideBox"; Filename: "{app}\BesideBox.exe"; WorkingDir: "{app}"; Tasks: desktopicon

[Registry]
Root: HKCU; Subkey: "Software\Microsoft\Windows\CurrentVersion\Uninstall\Ryadom"; ValueType: string; ValueName: "DisplayName"; ValueData: "{#MyAppName}"; Flags: uninsdeletekey
Root: HKCU; Subkey: "Software\Microsoft\Windows\CurrentVersion\Uninstall\Ryadom"; ValueType: string; ValueName: "DisplayVersion"; ValueData: "{#MyAppVersion}"
Root: HKCU; Subkey: "Software\Microsoft\Windows\CurrentVersion\Uninstall\Ryadom"; ValueType: string; ValueName: "Publisher"; ValueData: "BesideBox"
Root: HKCU; Subkey: "Software\Microsoft\Windows\CurrentVersion\Uninstall\Ryadom"; ValueType: string; ValueName: "InstallLocation"; ValueData: "{app}"
Root: HKCU; Subkey: "Software\Microsoft\Windows\CurrentVersion\Uninstall\Ryadom"; ValueType: string; ValueName: "DisplayIcon"; ValueData: "{app}\BesideBox.exe"
Root: HKCU; Subkey: "Software\Microsoft\Windows\CurrentVersion\Uninstall\Ryadom"; ValueType: string; ValueName: "UninstallString"; ValueData: """{uninstallexe}"""
Root: HKCU; Subkey: "Software\Microsoft\Windows\CurrentVersion\Uninstall\Ryadom"; ValueType: string; ValueName: "QuietUninstallString"; ValueData: """{uninstallexe}"" /SILENT"
Root: HKCU; Subkey: "Software\Microsoft\Windows\CurrentVersion\Uninstall\Ryadom"; ValueType: dword; ValueName: "NoModify"; ValueData: "1"
Root: HKCU; Subkey: "Software\Microsoft\Windows\CurrentVersion\Uninstall\Ryadom"; ValueType: dword; ValueName: "NoRepair"; ValueData: "1"
Root: HKCU; Subkey: "Software\Microsoft\Windows\CurrentVersion\Run"; ValueType: string; ValueName: "BesideBox"; ValueData: """{app}\BesideBox.exe"" --autostart"; Tasks: autostart; Flags: uninsdeletevalue

[Run]
Filename: "{app}\BesideBox.exe"; Description: "Запустить BesideBox"; Flags: nowait postinstall skipifsilent
Filename: "{app}\BesideBox.exe"; Flags: nowait; Check: WizardSilent

[Code]
function InitializeSetup(): Boolean;
begin
  Result := True;
end;

procedure InitializeWizard();
begin
  { На обновлении сохраняем фактическое состояние автозапуска, даже если
    пользователь менял его в приложении, а не в установщике. }
  if (not WizardSilent) and RegValueExists(HKCU, 'Software\Microsoft\Windows\CurrentVersion\Run', 'Ryadom') then
    WizardForm.TasksList.Checked[1] := True;
end;

procedure CurStepChanged(CurStep: TSetupStep);
var
  RunValue: String;
  ResultCode: Integer;
begin
  if CurStep = ssPostInstall then
  begin
    RunValue := '"' + ExpandConstant('{app}') + '\BesideBox.exe" --autostart';
    if WizardIsTaskSelected('autostart') then
      RegWriteStringValue(HKCU, 'Software\Microsoft\Windows\CurrentVersion\Run', 'BesideBox', RunValue)
    else
      RegDeleteValue(HKCU, 'Software\Microsoft\Windows\CurrentVersion\Run', 'Ryadom');
    RegDeleteValue(HKCU, 'Software\Microsoft\Windows\CurrentVersion\Run', 'Ryadom');
    if (not WizardSilent) and WizardIsTaskSelected('firewall') then
    begin
      if not ShellExec('runas', ExpandConstant('{app}\BesideBox.exe'), '--install-firewall', ExpandConstant('{app}'), SW_HIDE, ewWaitUntilTerminated, ResultCode) then
        Log('Firewall helper was not started (UAC declined).')
      else if ResultCode <> 0 then
        Log('Firewall helper failed with code ' + IntToStr(ResultCode) + '.');
    end;
  end;
end;

procedure CurUninstallStepChanged(CurUninstallStep: TUninstallStep);
begin
  if CurUninstallStep = usPostUninstall then
  begin
    RegDeleteValue(HKCU, 'Software\Microsoft\Windows\CurrentVersion\Run', 'Ryadom');
    RegDeleteValue(HKCU, 'Software\Microsoft\Windows\CurrentVersion\Run', 'BesideBox');
  end;
end;
