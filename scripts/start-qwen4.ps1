[CmdletBinding()]
param(
    [Parameter(Mandatory)][string]$ModelPath,
    [string]$LlamaServer = 'llama-server',
    [ValidateRange(2048, 131072)][int]$ContextSize = 8192,
    [ValidateRange(0, 99)][int]$GpuLayers = 14
)
$ErrorActionPreference = 'Stop'
$model = Get-Item -LiteralPath $ModelPath
if ($model.PSIsContainer -or $model.Extension -ne '.gguf') {
    throw 'Select a Qwen4 GGUF file (the first shard for a split model).'
}
$server = Get-Command -Name $LlamaServer -CommandType Application -ErrorAction Stop
& $server.Source --model $model.FullName --alias 'qwen4:35b-a3b' --host 127.0.0.1 --port 1234 --ctx-size $ContextSize --parallel 1 --gpu-layers $GpuLayers --batch-size 128 --ubatch-size 64 -ot per_layer_token_embd=CPU --reasoning off --no-warmup --no-webui --sleep-idle-seconds 120
exit $LASTEXITCODE
