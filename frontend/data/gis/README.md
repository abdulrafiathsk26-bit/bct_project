# District boundary reference data

Run `powershell -ExecutionPolicy Bypass -File .\\scripts\\fetch-district-boundaries.ps1` from the project root to create `frontend/data/gis/districts.geojson`.

The script retrieves the Krishna and NTR administrative relation geometries from OpenStreetMap and combines them into one GeoJSON FeatureCollection. The map loads this file as a read-only Leaflet layer, separate from all drawing/editing feature groups.

**Important:** these are OpenStreetMap reference outlines, not government-certified cadastral or survey boundaries. Verify the current relation names/geometry against the latest Andhra Pradesh district notifications before presenting them as authoritative. OSM data is © OpenStreetMap contributors and is available under the Open Database License (ODbL); retain attribution and comply with the licence.

The current D_READY_SAFETY source ZIP did not contain a current Krishna/NTR district GeoJSON file. The GIS code therefore reports when the boundary file has not yet been installed rather than drawing a fabricated boundary.
