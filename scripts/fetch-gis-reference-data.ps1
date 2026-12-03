$ErrorActionPreference = 'Stop'
$ProjectRoot = (Get-Location).Path
$RawDir = Join-Path $ProjectRoot 'data\gis\raw'
$ExtractDir = Join-Path $RawDir 'nwic-districts'
$ScriptDir = Join-Path $ProjectRoot 'scripts'
$PrepScript = Join-Path $ScriptDir 'prepare-gis-reference-data.js'

if (!(Test-Path (Join-Path $ProjectRoot 'package.json'))) { throw 'Run this script from the project root (the folder containing package.json).' }
if (!(Test-Path $PrepScript)) { throw "Missing $PrepScript. Copy the accompanying JS file into your project's scripts folder first." }
New-Item -ItemType Directory -Path $RawDir -Force | Out-Null
New-Item -ItemType Directory -Path $ExtractDir -Force | Out-Null

$districtZip = Join-Path $RawDir 'district_nwic_geojson.zip'
$riverFile = Join-Path $RawDir 'river_network.geojson'
$districtUrl = 'https://nwdp.nwic.gov.in/dataset/6c1af675-1dec-4927-882c-c1ba9d73f76b/resource/8d9aa2e9-9806-4f26-a4ac-48ba21e9b96d/download/district_nwic_geojson.zip'
$riverUrl = 'https://nwdp.nwic.gov.in/dataset/3209962f-d0ff-45b8-910a-209bf69a0ccf/resource/6e552705-842d-40a4-92b2-8506bb66df2a/download/river_network.geojson'

$headers = @{ 'User-Agent' = 'LandRecordGISPrototype/1.0 (local reference data acquisition)' }
Write-Host '1/4 Downloading GSI district-boundary dataset from NWIC...' -ForegroundColor Cyan
Invoke-WebRequest -Uri $districtUrl -OutFile $districtZip -Headers $headers -TimeoutSec 180
if ((Get-Item $districtZip).Length -lt 10000) { throw 'District ZIP is unexpectedly small. Download may have returned an error page.' }
Expand-Archive -LiteralPath $districtZip -DestinationPath $ExtractDir -Force

Write-Host '2/4 Downloading CWC River Network GeoJSON from NWIC...' -ForegroundColor Cyan
Invoke-WebRequest -Uri $riverUrl -OutFile $riverFile -Headers $headers -TimeoutSec 180
$riverText = Get-Content $riverFile -Raw
try { $riverJson = $riverText | ConvertFrom-Json } catch { throw 'CWC river download is not valid JSON.' }
if ($null -eq $riverJson.features -or $riverJson.features.Count -eq 0) { throw 'CWC river GeoJSON contains no features.' }

Write-Host '3/4 Downloading OSM road and waterway vectors for Krishna and NTR...' -ForegroundColor Cyan
$districts = @(
    @{ Name = 'Krishna'; Wikidata = 'Q15382'; Code = 'REGION-01' },
    @{ Name = 'NTR'; Wikidata = 'Q110876763'; Code = 'REGION-02' }
)
$endpoints = @('https://overpass.kumi.systems/api/interpreter', 'https://overpass-api.de/api/interpreter')
foreach ($d in $districts) {
    $query = @"
[out:json][timeout:180];
area["boundary"="administrative"]["admin_level"="5"]["wikidata"="$($d.Wikidata)"]->.districtArea;
(
  way(area.districtArea)["highway"];
  way(area.districtArea)["waterway"];
  way(area.districtArea)["natural"="water"];
  way(area.districtArea)["landuse"="reservoir"];
  way(area.districtArea)["water"];
);
out body geom;
"@
    $success = $false
    foreach ($endpoint in $endpoints) {
        try {
            Write-Host "  Querying $($d.Name) via $endpoint" -ForegroundColor Gray
            $body = 'data=' + [uri]::EscapeDataString($query)
            $response = Invoke-WebRequest -Uri $endpoint -Method Post -Body $body -ContentType 'application/x-www-form-urlencoded' -Headers $headers -TimeoutSec 240
            $parsed = $response.Content | ConvertFrom-Json
            if ($parsed.remark) { throw "Overpass returned a query warning/error: $($parsed.remark)" }
            if ($null -eq $parsed.elements -or $parsed.elements.Count -eq 0) { throw "No OSM features returned for $($d.Name). Check its boundary relation and retry later." }
            $out = Join-Path $RawDir ("osm-{0}.json" -f $d.Name.ToLowerInvariant())
            $response.Content | Set-Content -LiteralPath $out -Encoding UTF8
            Write-Host "  Saved $($parsed.elements.Count) OSM elements for $($d.Name)." -ForegroundColor Green
            $success = $true
            break
        }
        catch {
            Write-Warning "Endpoint failed for $($d.Name): $($_.Exception.Message)"
            if ($_.Exception.Response -and [int]$_.Exception.Response.StatusCode -in @(429, 504)) {
                Write-Host 'Waiting 35 seconds before trying the next endpoint...' -ForegroundColor Yellow
                Start-Sleep -Seconds 35
            }
        }
    }
    if (!$success) { throw "Could not download OSM features for $($d.Name) from the available Overpass endpoints. No project/database data has been changed." }
}

Write-Host '4/4 Validating and preparing GeoJSON files...' -ForegroundColor Cyan
node $PrepScript --raw-dir $RawDir --district-dir $ExtractDir
if ($LASTEXITCODE -ne 0) { throw 'GIS preparation script reported a failure. Review the errors above.' }

Write-Host "`nAcquisition finished. Raw source files: $RawDir" -ForegroundColor Green
Write-Host 'Prepared reference layers are in data\gis. Nothing was written to SQLite or blockchain.' -ForegroundColor Green
