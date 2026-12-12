District Boundary Reference Data

This directory contains the GeoJSON reference boundaries used by the frontend GIS map.

## Current Data

- districts.geojson: Krishna and NTR district reference boundaries.
- Source: OpenStreetMap administrative relation geometries.
- Format: GeoJSON FeatureCollection.

## Regenerating the Data

From the project root, run:

powershell -ExecutionPolicy Bypass -File .\scripts\fetch-district-boundaries.ps1

## Important Limitations

These boundaries are reference outlines, not government-certified cadastral or survey boundaries. They must not be treated as legal land-title evidence.

OpenStreetMap data is Copyright OpenStreetMap contributors and is available under the Open Database License (ODbL). Preserve attribution and comply with its licence.
