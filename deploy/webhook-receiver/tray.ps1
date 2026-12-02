# A tray icon that keeps "Identify now" working on a Windows PC.
#   - starts the webhook receiver and (unless -NoTunnel) the SSH tunnel to the API
#   - checks them every few seconds and starts whichever has stopped
#   - green = both listening, amber = one listening, red = neither, grey = stopped from the menu
#   - menu: restart, stop/start, open the log folder; shows the last activity and the Claude sign-in expiry
# It uses the same files as start-agent-runner.ps1 (tmp\agent\secret.txt and tmp\agent\mcp.json).
# Usage:
#   powershell -File deploy/webhook-receiver/tray.ps1 -SshHost <ssh alias> -NodePath <path to node.exe, Node 22>
#   add -InstallStartup once to start it at every sign-in (a shortcut in your Startup folder)
param(
  [string]$SshHost = $env:CABLES_SSH_HOST,
  [Parameter(Mandatory)][string]$NodePath,
  [int]$TunnelPort = 3031,
  [int]$ApiPort = 3030,
  [int]$ListenPort = 8787,
  [string]$Model = 'sonnet',
  [switch]$NoTunnel,
  [switch]$InstallStartup
)
$ErrorActionPreference = 'Stop'
$root = (Resolve-Path (Join-Path $PSScriptRoot '..\..')).Path
$state = Join-Path $root 'tmp\agent'
if (-not (Test-Path (Join-Path $state 'secret.txt')) -or -not (Test-Path (Join-Path $state 'mcp.json'))) { throw 'Missing tmp\agent\secret.txt or tmp\agent\mcp.json' }
if (-not $NoTunnel -and -not $SshHost) { throw 'Give -SshHost or set CABLES_SSH_HOST (or use -NoTunnel)' }

if ($InstallStartup) {
  $link = Join-Path ([Environment]::GetFolderPath('Startup')) 'Cable box agent runner.lnk'
  $arguments = "-NoProfile -WindowStyle Hidden -File `"$PSCommandPath`" -NodePath `"$NodePath`" -TunnelPort $TunnelPort -ApiPort $ApiPort -ListenPort $ListenPort -Model $Model"
  if ($NoTunnel) { $arguments += ' -NoTunnel' } else { $arguments += " -SshHost `"$SshHost`"" }
  $shortcut = (New-Object -ComObject WScript.Shell).CreateShortcut($link)
  $shortcut.TargetPath = (Get-Command powershell.exe).Source
  $shortcut.Arguments = $arguments
  $shortcut.WorkingDirectory = $root
  $shortcut.Save()
  Write-Host "Will start at sign-in: $link"
  return
}

Add-Type -AssemblyName System.Windows.Forms, System.Drawing
$mutex = New-Object System.Threading.Mutex($false, 'Local\cable-box-agent-runner-tray')
if (-not $mutex.WaitOne(0)) { Write-Host 'The tray is already running.'; return }

$env:IDENTIFY_WEBHOOK_SECRET = (Get-Content (Join-Path $state 'secret.txt') -Raw).Trim()
$env:AGENT_COMMAND = "$NodePath deploy/webhook-receiver/run-agent.mjs"
$env:AGENT_MCP_CONFIG = Join-Path $state 'mcp.json'
$env:AGENT_MODEL = $Model
$env:BIND_ADDRESS = '0.0.0.0'
$env:PORT = "$ListenPort"

$script:stopped = $false
$script:children = @{}

function Test-Port([int]$port) {
  $client = New-Object System.Net.Sockets.TcpClient
  try {
    $pending = $client.BeginConnect('127.0.0.1', $port, $null, $null)
    return ($pending.AsyncWaitHandle.WaitOne(500) -and $client.Connected)
  } catch { return $false } finally { $client.Close() }
}

function Start-Child([string]$name) {
  # An old child that is still running is left alone; a port already in use is adopted, not duplicated.
  if ($name -eq 'tunnel') {
    $script:children[$name] = Start-Process ssh -PassThru -WindowStyle Hidden -RedirectStandardError (Join-Path $state 'tunnel.err') -ArgumentList '-N', '-L', "${TunnelPort}:127.0.0.1:${ApiPort}", '-o', 'ExitOnForwardFailure=yes', '-o', 'ServerAliveInterval=30', '-o', 'ServerAliveCountMax=2', '-o', 'ConnectTimeout=10', '-o', 'BatchMode=yes', $SshHost
  } else {
    $script:children[$name] = Start-Process $NodePath -PassThru -WindowStyle Hidden -WorkingDirectory $root -ArgumentList 'deploy/webhook-receiver/receiver.mjs' -RedirectStandardOutput (Join-Path $state 'receiver.log') -RedirectStandardError (Join-Path $state 'receiver.err')
  }
}

function Stop-Children {
  foreach ($port in @($ListenPort, $(if (-not $NoTunnel) { $TunnelPort }))) {
    if (-not $port) { continue }
    Get-NetTCPConnection -LocalPort $port -State Listen -ErrorAction SilentlyContinue | ForEach-Object { Stop-Process -Id $_.OwningProcess -Force -ErrorAction SilentlyContinue }
  }
  foreach ($child in $script:children.Values) { if ($child -and -not $child.HasExited) { Stop-Process -Id $child.Id -Force -ErrorAction SilentlyContinue } }
  $script:children = @{}
}

function New-StatusIcon([System.Drawing.Color]$color) {
  $bitmap = New-Object System.Drawing.Bitmap 32, 32
  $graphics = [System.Drawing.Graphics]::FromImage($bitmap)
  $graphics.SmoothingMode = 'AntiAlias'
  $graphics.FillEllipse((New-Object System.Drawing.SolidBrush $color), 3, 3, 26, 26)
  $graphics.DrawEllipse((New-Object System.Drawing.Pen ([System.Drawing.Color]::FromArgb(90, 0, 0, 0)), 2), 3, 3, 26, 26)
  $graphics.Dispose()
  $icon = [System.Drawing.Icon]::FromHandle($bitmap.GetHicon())
  return $icon
}
$icons = @{
  green = New-StatusIcon ([System.Drawing.Color]::FromArgb(46, 160, 67))
  amber = New-StatusIcon ([System.Drawing.Color]::FromArgb(219, 151, 0))
  red   = New-StatusIcon ([System.Drawing.Color]::FromArgb(207, 34, 46))
  grey  = New-StatusIcon ([System.Drawing.Color]::FromArgb(130, 130, 130))
}

$tray = New-Object System.Windows.Forms.NotifyIcon
$menu = New-Object System.Windows.Forms.ContextMenuStrip
$statusItem = $menu.Items.Add('Starting...'); $statusItem.Enabled = $false
$activityItem = $menu.Items.Add('No activity yet'); $activityItem.Enabled = $false
$signInItem = $menu.Items.Add(''); $signInItem.Enabled = $false; $signInItem.Visible = $false
$null = $menu.Items.Add('-')
$toggleItem = $menu.Items.Add('Stop')
$restartItem = $menu.Items.Add('Restart')
$logItem = $menu.Items.Add('Open log folder')
$null = $menu.Items.Add('-')
$exitItem = $menu.Items.Add('Exit (stops the runner)')
$tray.ContextMenuStrip = $menu
$tray.Visible = $true

function Update-Tray {
  $receiverUp = Test-Port $ListenPort
  $tunnelUp = if ($NoTunnel) { $true } else { Test-Port $TunnelPort }
  if ($script:stopped) { $key = 'grey'; $text = 'Stopped' }
  elseif ($receiverUp -and $tunnelUp) { $key = 'green'; $text = 'Running' }
  elseif ($receiverUp -or $tunnelUp) { $key = 'amber'; $text = $(if ($receiverUp) { 'Receiver up, tunnel down' } else { 'Tunnel up, receiver down' }) }
  else { $key = 'red'; $text = 'Down' }
  $tray.Icon = $icons[$key]
  $tray.Text = "Cable box agent: $text"
  $statusItem.Text = "Agent runner: $text"
  $toggleItem.Text = $(if ($script:stopped) { 'Start' } else { 'Stop' })
  $log = Join-Path $state 'receiver.log'
  if (Test-Path $log) { $activityItem.Text = 'Last activity: ' + (Get-Item $log).LastWriteTime.ToString('yyyy-MM-dd HH:mm') }
  $err = Join-Path $state 'receiver.err'
  $signInItem.Visible = $false
  if (Test-Path $err) {
    $line = Get-Content $err -Tail 20 | Where-Object { $_ -match 'sign-in ends between (\S+) and (\S+)' } | Select-Object -Last 1
    if ($line -and $line -match 'sign-in ends between (\S+) and (\S+)') { $signInItem.Text = "Claude sign-in ends $($Matches[1]) to $($Matches[2])"; $signInItem.Visible = $true }
  }
}

function Invoke-Supervise {
  if ($script:stopped) { return }
  if (-not (Test-Port $ListenPort)) { Start-Child 'receiver' }
  if (-not $NoTunnel -and -not (Test-Port $TunnelPort)) { Start-Child 'tunnel' }
}

$toggleItem.add_Click({
  if ($script:stopped) { $script:stopped = $false; Invoke-Supervise } else { $script:stopped = $true; Stop-Children }
  Update-Tray
})
$restartItem.add_Click({ Stop-Children; $script:stopped = $false; Start-Sleep -Milliseconds 500; Invoke-Supervise; Update-Tray })
$logItem.add_Click({ Start-Process explorer.exe $state })
$exitItem.add_Click({ $timer.Stop(); Stop-Children; $tray.Visible = $false; [System.Windows.Forms.Application]::Exit() })

$timer = New-Object System.Windows.Forms.Timer
$timer.Interval = 5000
$timer.add_Tick({ try { Invoke-Supervise; Update-Tray } catch { $tray.Text = 'Cable box agent: error' } })
Invoke-Supervise
Start-Sleep -Seconds 2
Update-Tray
$timer.Start()
[System.Windows.Forms.Application]::Run()
$mutex.ReleaseMutex()
