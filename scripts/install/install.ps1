param([string]$Version)
$ErrorActionPreference = 'Stop'
$ProgressPreference = 'SilentlyContinue'
if ([string]::IsNullOrEmpty($Version)) {
    $Version = (Invoke-RestMethod 'https://api.github.com/repos/Wuerike/mirai/releases/latest').tag_name
}
if ($Version -notmatch '^v[0-9]+\.[0-9]+\.[0-9]+$') { throw 'Informe uma tag no formato v0.1.0.' }
if (-not [Environment]::Is64BitOperatingSystem) { throw 'O instalador requer Windows de 64 bits.' }
$asset = "Mirai-$($Version.Substring(1))-windows-x64.exe"
$base = "https://github.com/Wuerike/mirai/releases/download/$Version"
$work = Join-Path ([IO.Path]::GetTempPath()) ([Guid]::NewGuid().ToString())
New-Item -ItemType Directory -Path $work | Out-Null
try {
    $file = Join-Path $work $asset
    Invoke-WebRequest -UseBasicParsing "$base/$asset" -OutFile $file
    $sums = (Invoke-WebRequest -UseBasicParsing "$base/SHA256SUMS").Content
    if ($sums -is [byte[]]) { $sums = [Text.Encoding]::UTF8.GetString($sums) }
    $pattern = '(?m)^([a-fA-F0-9]{64})  ' + [regex]::Escape($asset) + '\r?$'
    $hash = [regex]::Match($sums, $pattern)
    if (-not $hash.Success -or (Get-FileHash -Algorithm SHA256 $file).Hash -ne $hash.Groups[1].Value) {
        throw 'Falha na verificação SHA-256.'
    }
    $setup = Start-Process -FilePath $file -Wait -PassThru
    if ($setup.ExitCode -ne 0) { throw "O instalador retornou $($setup.ExitCode)." }
} finally {
    Remove-Item -LiteralPath $work -Recurse -Force
}
