$ErrorActionPreference = 'Stop'
$root = Split-Path -Parent $PSScriptRoot

Push-Location (Join-Path $root 'ScrabbleFrontend')
try {
    & npm run build
    if ($LASTEXITCODE -ne 0) { throw 'Budowa frontendu nie powiodła się.' }
}
finally {
    Pop-Location
}

$output = Join-Path $root 'publish'
& dotnet publish (Join-Path $root 'ScrabbleBackend\ScrabbleBackend\ScrabbleBackend.csproj') -c Release -o $output
if ($LASTEXITCODE -ne 0) { throw 'Publikowanie backendu nie powiodło się.' }

$webroot = Join-Path $output 'wwwroot'
New-Item -ItemType Directory -Path $webroot -Force | Out-Null
Copy-Item -Path (Join-Path $root 'ScrabbleFrontend\dist\ScrabbleFrontend\browser\*') -Destination $webroot -Recurse -Force
Write-Host "Gotowe. Uruchom: Set-Location '$output'; dotnet .\ScrabbleBackend.dll --urls http://0.0.0.0:5000"
