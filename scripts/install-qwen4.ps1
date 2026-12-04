[CmdletBinding()]
param([string]$InstallRoot)
$ErrorActionPreference = 'Stop'
if (-not $InstallRoot) { $InstallRoot = Read-Host 'Windows drive or base folder for Qwen4 (for example D:\Tools)' }
if ($InstallRoot -match '^[A-Za-z]:$') { $InstallRoot += '\' }
if ($InstallRoot -notmatch '^[A-Za-z]:[\\/]') { throw 'Enter an absolute local drive or folder.' }
if ([Runtime.InteropServices.RuntimeInformation]::OSArchitecture -ne 'X64') { throw 'This runtime requires x64 Windows.' }
$root = [IO.Path]::GetFullPath((Join-Path $InstallRoot 'kenh-qwen4'))
$sourceLauncher = Join-Path $PSScriptRoot 'start-qwen4.ps1'
if (-not (Test-Path -LiteralPath $sourceLauncher -PathType Leaf)) { throw 'Keep start-qwen4.ps1 beside this installer.' }

function Get-VerifiedFile($Uri, $Destination, $Sha256) {
    if (Test-Path -LiteralPath $Destination -PathType Leaf) {
        if ((Get-FileHash -LiteralPath $Destination -Algorithm SHA256).Hash -ne $Sha256) { throw "Unexpected existing file: $Destination" }
        return
    }
    $partial = "$Destination.partial"
    & curl.exe --fail --location --retry 3 --continue-at - --output $partial $Uri
    if ($LASTEXITCODE) { throw "Download interrupted. Run the installer again to resume: $Destination" }
    if ((Get-FileHash -LiteralPath $partial -Algorithm SHA256).Hash -ne $Sha256) {
        throw "Checksum mismatch. Check and remove the incomplete file before retrying: $partial"
    }
    [IO.File]::Move($partial, $Destination)
}

$variant = 'UD-IQ1_S'
$weights = Join-Path $root "weights/$variant"
[void][IO.Directory]::CreateDirectory($weights)
$lock = [IO.File]::Open((Join-Path $root '.install.lock'), 'OpenOrCreate', 'Write', 'None')
try {
    $archive = Join-Path $root 'llama-b12977.zip'
    Get-VerifiedFile 'https://github.com/ggml-org/llama.cpp/releases/download/b12977/llama-b12977-bin-win-vulkan-x64.zip' $archive '7eb25d19b6279242eadcd6bca45a1ffb2660b7de7fe074014ae6e2dc739c511f'
    $runtime = Join-Path $root 'runtime'
    if (-not (Test-Path -LiteralPath $runtime)) {
        $stage = Join-Path $root ('runtime-' + [Guid]::NewGuid().ToString('N'))
        Expand-Archive -LiteralPath $archive -DestinationPath $stage
        [IO.Directory]::Move($stage, $runtime)
    }
    $server = Join-Path $runtime 'llama-server.exe'
    if ((Get-FileHash -LiteralPath $server -Algorithm SHA256).Hash -ne '7398415776427543d9c123a8473f20890f310d72cf6cc7500cf54266c6558ff6') { throw "Unexpected llama-server: $server" }
    $base = 'https://huggingface.co/unsloth/Qwen4-35B-A3B-GGUF/resolve/85a51187d937d87d799be9a10fa30732ee31432c/UD-IQ1_S/'
    $files = [ordered]@{
        'Qwen4-35B-A3B-UD-IQ1_S-00001-of-00002.gguf' = '83f6df72874c45d9340bb44a4de493a20484422035cb1c9b25cbf36d807a9a96'
        'Qwen4-35B-A3B-UD-IQ1_S-00002-of-00002.gguf' = '419b93856e79a6f2338160d98d3b6b75042c57786af92c3010405b7b808dc4b4'
    }
    foreach ($file in $files.Keys) { Get-VerifiedFile ($base + $file) (Join-Path $weights $file) $files[$file] }
    $launcher = Join-Path $root 'start-qwen4.ps1'
    if (![IO.File]::Exists($launcher)) { [IO.File]::Copy($sourceLauncher, $launcher) }
    $escaped = $root.Replace("'", "''")
    Write-Output "Installed Qwen4 in $root"
    Write-Output "& '$escaped\start-qwen4.ps1' -LlamaServer '$escaped\runtime\llama-server.exe' -ModelPath '$escaped\weights\$variant\$($files.Keys | Select-Object -First 1)'"
} finally { $lock.Dispose() }
