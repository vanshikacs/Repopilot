# Run from any directory on Windows with the project's locked packages in npm's cache.
$ErrorActionPreference = 'Stop'
$source = $PSScriptRoot
$root = (Resolve-Path (Join-Path $source '../..')).Path
$consumer = New-Item -Type Directory -Path (Join-Path ([IO.Path]::GetTempPath()) ("repopilot-vae-" + [guid]::NewGuid()))
function CheckExit([int] $expected) {
    if ($LASTEXITCODE -ne $expected) { throw "Expected exit $expected, received $LASTEXITCODE" }
}
Push-Location $root
try {
    npm.cmd run build -w checker
    CheckExit 0
    Push-Location checker
    try {
        $packed = npm.cmd pack --offline --ignore-scripts --json --pack-destination $consumer.FullName
        CheckExit 0
    } finally { Pop-Location }
} finally { Pop-Location }
Copy-Item -LiteralPath "$source/upstream" -Destination $consumer.FullName -Recurse
Copy-Item "$source/*.mjs" $consumer.FullName
Push-Location $consumer.FullName
try {
    New-Item -Type Directory evidence | Out-Null
    '{"private":true,"type":"module"}' | Set-Content package.json -Encoding ascii
    $tarball = './' + ($packed | ConvertFrom-Json).filename
    npm.cmd install --offline --ignore-scripts --no-fund --no-audit $tarball dataloader@2.2.3 fast-check@4.3.0 zod@3.25.76 pure-rand@7.0.1
    CheckExit 0
    node experiment.mjs
    CheckExit 0
    node edges.mjs
    CheckExit 0
    $cli = 'node_modules/@repopilot/check/dist/cli.js'
    node $cli run parent --suite candidacy.mjs --large --private --save evidence/witness.json
    CheckExit 1
    node $cli replay parent --suite candidacy.mjs --input evidence/witness.json --report evidence/observation.json
    CheckExit 1
    node $cli compare corrected --suite candidacy.mjs --input evidence/witness.json --report evidence/comparison.json
    CheckExit 0
    node $cli replay corrected --suite candidacy.mjs --input evidence/witness.json
    CheckExit 2
    Copy-Item evidence/*.json "$source/evidence"
    Write-Output "Installed consumer and tarball retained in $consumer"
} finally { Pop-Location }
