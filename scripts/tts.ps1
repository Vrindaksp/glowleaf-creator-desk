# Offline text-to-speech with the built-in Windows voice. Usage: powershell -File scripts/tts.ps1 <lines.json> <outDir> [voice]
# lines.json: { "id": "text to say", ... }  ->  <outDir>/<id>.wav
param([string]$Lines, [string]$OutDir, [string]$Voice = "Microsoft Zira Desktop")
Add-Type -AssemblyName System.Speech
$synth = New-Object System.Speech.Synthesis.SpeechSynthesizer
$synth.SelectVoice($Voice)
$synth.Rate = -1
$synth.Volume = 100
New-Item -ItemType Directory -Force $OutDir | Out-Null
$map = Get-Content -Raw -Encoding UTF8 $Lines | ConvertFrom-Json
foreach ($p in $map.PSObject.Properties) {
  $path = Join-Path $OutDir ($p.Name + ".wav")
  $synth.SetOutputToWaveFile($path)
  $synth.Speak([string]$p.Value)
}
$synth.SetOutputToNull()
$synth.Dispose()
Write-Output ("wrote " + @($map.PSObject.Properties).Count + " clips to " + $OutDir)
