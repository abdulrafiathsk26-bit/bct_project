$ErrorActionPreference = "Stop"

# Current OSM administrative relation candidates for the two project districts.
# Each relation is checked live for its name and administrative tags before export.
$relations = @(
    @{ Name = "Krishna"; Id = "2022135" },
    @{ Name = "NTR"; Id = "14000341" }
)

$projectRoot = Split-Path -Parent $PSScriptRoot
$outputDir = Join-Path $projectRoot "frontend\data\gis"
$outputFile = Join-Path $outputDir "districts.geojson"
New-Item -ItemType Directory -Force -Path $outputDir | Out-Null

$features = @()
foreach ($relation in $relations) {
    Write-Host "Verifying $($relation.Name) relation $($relation.Id)..."
    $metadata = Invoke-RestMethod -Uri "https://api.openstreetmap.org/api/0.6/relation/$($relation.Id).json" -Method Get -Headers @{
        "User-Agent" = "BlockchainLandRecordPrototype/1.0"
    }
    $element = $metadata.elements | Where-Object { $_.type -eq "relation" -and [string]$_.id -eq $relation.Id } | Select-Object -First 1
    if (-not $element -or $element.tags.name -ne $relation.Name -or
        $element.tags.boundary -ne "administrative" -or $element.tags.admin_level -ne "5") {
        throw "OSM relation $($relation.Id) no longer verifies as $($relation.Name) district/admin_level=5. Stop and review the current relation before continuing."
    }

    Write-Host "Downloading $($relation.Name) boundary..."
    $uri = "https://polygons.openstreetmap.fr/get_geojson.py?id=$($relation.Id)&params=0"
    $response = Invoke-RestMethod -Uri $uri -Method Get -Headers @{
        "User-Agent" = "BlockchainLandRecordPrototype/1.0"
    }

    if (-not $response -or $response.type -ne "GeometryCollection" -or -not $response.geometries) {
        throw "Unexpected or empty GeoJSON response for $($relation.Name). No file was written."
    }

    $polygon = $response.geometries |
        Where-Object { $_.type -in @("Polygon", "MultiPolygon") } |
        Select-Object -First 1
    if (-not $polygon) {
        throw "No Polygon/MultiPolygon geometry returned for $($relation.Name)."
    }

    $features += @{
        type = "Feature"
        properties = @{
            name = $relation.Name
            osm_relation_id = $relation.Id
            source = "OpenStreetMap"
            boundary_type = "administrative reference outline"
            editable = $false
        }
        geometry = $polygon
    }
    Start-Sleep -Seconds 2
}

$collection = @{
    type = "FeatureCollection"
    name = "Krishna and NTR district reference boundaries"
    attribution = "© OpenStreetMap contributors — ODbL"
    features = $features
}

$json = $collection | ConvertTo-Json -Depth 100
$tempFile = "$outputFile.tmp"
[System.IO.File]::WriteAllText($tempFile, $json, [System.Text.UTF8Encoding]::new($false))
Move-Item -Force $tempFile $outputFile

Write-Host ""
Write-Host "Saved: $outputFile" -ForegroundColor Green
Write-Host "District outlines are read-only reference geometry, not cadastral/legal survey boundaries."
