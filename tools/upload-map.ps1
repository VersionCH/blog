#requires -Version 5.1
<#
.SYNOPSIS
    Sync the local map-site directory to a Cloudflare R2 bucket.

.DESCRIPTION
    Uses an rclone remote that is already configured (default name: r2, see DEPLOY.md 2.4).
    "sync" mirrors the source: extra objects in the bucket are deleted, so use a dedicated bucket.

.EXAMPLE
    pwsh -File scripts\upload-map.ps1
    pwsh -File scripts\upload-map.ps1 -MapDir D:\map-site -Bucket xifyun-mc-map
#>
param(
    [string]$MapDir = (Join-Path (Split-Path $PSScriptRoot -Parent) 'map-site'),
    [string]$Remote = 'r2',
    [string]$Bucket = 'xifyun-mc-map'
)

$ErrorActionPreference = 'Stop'

if (-not (Get-Command rclone -ErrorAction SilentlyContinue)) {
    throw 'rclone not found. Install it first: winget install Rclone.Rclone'
}
if (-not (Test-Path -LiteralPath $MapDir)) {
    throw "Map directory not found: $MapDir"
}
if (-not (Test-Path -LiteralPath (Join-Path $MapDir 'index.html'))) {
    throw "$MapDir does not contain index.html; wrong directory?"
}

Write-Host "source : $MapDir"
Write-Host "target : ${Remote}:$Bucket"
Write-Host 'syncing (about 1 GB on the first run, only changed files afterwards)...'

rclone sync $MapDir "${Remote}:$Bucket" `
    --progress `
    --transfers 32 `
    --checkers 32 `
    --s3-chunk-size 32M `
    --s3-upload-cutoff 32M

if ($LASTEXITCODE -ne 0) {
    throw "rclone sync failed with exit code $LASTEXITCODE"
}

Write-Host ''
Write-Host 'remote stats:'
rclone size "${Remote}:$Bucket"
Write-Host 'done. verify: https://map.xifyun.me/index.html'
