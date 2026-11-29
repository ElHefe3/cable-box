# Starts what "Identify now" needs on a Windows PC that has Claude Code signed in:
#   1. an SSH tunnel to the API (skip with -NoTunnel when the PC can reach the API directly)
#   2. the webhook receiver, which runs deploy/webhook-receiver/run-agent.mjs when the server calls it
# Nothing secret lives in this file. Put the files below in tmp/agent/ (git-ignored):
#   secret.txt  the same value as IDENTIFY_WEBHOOK_SECRET on the server
#   mcp.json    an MCP config naming the cable-box server; use the absolute path of a Node 22 node.exe as its command
# Usage: powershell -File deploy/webhook-receiver/start-agent-runner.ps1 -SshHost <ssh alias of the server> -NodePath <path to node.exe, Node 22>
param(
  [string]$SshHost = $env:CABLES_SSH_HOST,
  [Parameter(Mandatory)][string]$NodePath,
  [int]$TunnelPort = 3031,
  [int]$ApiPort = 3030,
  [int]$ListenPort = 8787,
  [string]$Model = 'sonnet',
  [switch]$NoTunnel
)
$ErrorActionPreference = 'Stop'
$root = Resolve-Path (Join-Path $PSScriptRoot '..\..')
$state = Join-Path $root 'tmp\agent'
if (-not (Test-Path (Join-Path $state 'secret.txt')) -or -not (Test-Path (Join-Path $state 'mcp.json'))) { throw "Missing tmp\agent\secret.txt or tmp\agent\mcp.json" }
if (-not $NoTunnel) {
  if (-not $SshHost) { throw 'Give -SshHost or set CABLES_SSH_HOST' }
  Start-Process ssh -ArgumentList '-N', '-L', "${TunnelPort}:127.0.0.1:${ApiPort}", '-o', 'ExitOnForwardFailure=yes', '-o', 'ServerAliveInterval=30', $SshHost -WindowStyle Hidden
}
$env:IDENTIFY_WEBHOOK_SECRET = (Get-Content (Join-Path $state 'secret.txt') -Raw).Trim()
$env:AGENT_COMMAND = "$NodePath deploy/webhook-receiver/run-agent.mjs"
$env:AGENT_MCP_CONFIG = Join-Path $state 'mcp.json'
$env:AGENT_MODEL = $Model
$env:BIND_ADDRESS = '0.0.0.0'
$env:PORT = "$ListenPort"
Start-Process $NodePath -ArgumentList 'deploy/webhook-receiver/receiver.mjs' -WorkingDirectory $root -WindowStyle Hidden `
  -RedirectStandardOutput (Join-Path $state 'receiver.log') -RedirectStandardError (Join-Path $state 'receiver.err')
Write-Host "Agent runner listening on port $ListenPort. Logs: tmp\agent\receiver.log"
