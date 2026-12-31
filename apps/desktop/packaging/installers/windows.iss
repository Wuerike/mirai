[Setup]
AppId=dev.mirai.desktop
AppName=Mirai
AppVersion={#AppVersion}
AppPublisher=Wuerike
AppPublisherURL=https://github.com/Wuerike/mirai
DefaultDirName={localappdata}\Programs\Mirai
DefaultGroupName=Mirai
PrivilegesRequired=lowest
ArchitecturesAllowed=x64compatible
ArchitecturesInstallIn64BitMode=x64compatible
DisableProgramGroupPage=yes
UninstallDisplayIcon={app}\Mirai.exe
OutputDir={#OutputDir}
OutputBaseFilename=Mirai-{#AppVersion}-windows-x64
Compression=lzma2/fast
SolidCompression=yes

SetupIconFile=..\icons\midori-dark\mirai.ico

[Files]
Source: "{#SourceDir}\*"; DestDir: "{app}"; Flags: ignoreversion recursesubdirs createallsubdirs

[Icons]
Name: "{userprograms}\Mirai"; Filename: "{app}\Mirai.exe"; AppUserModelID: "dev.mirai.desktop"

[Registry]
Root: HKCU; Subkey: "Software\Classes\AppUserModelId\dev.mirai.desktop"; ValueType: string; ValueName: "DisplayName"; ValueData: "Mirai"; Flags: uninsdeletevalue uninsdeletekeyifempty
Root: HKCU; Subkey: "Software\Classes\AppUserModelId\dev.mirai.desktop"; ValueType: string; ValueName: "IconUri"; ValueData: "{app}\resources\app\desktop\icons\midori-dark\mirai.png"; Flags: createvalueifdoesntexist uninsdeletevalue uninsdeletekeyifempty
