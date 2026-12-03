# GIS reference data

This directory is intentionally empty in the source update until the operator runs the explicit import workflow in `GIS-INSTALL.md`.

Expected generated files:
- `source-discovery.json` — APSAC WFS feature-type discovery report.
- `apsac-wms-catalogue.json` — exact WMS layers and service status.
- `districts.geojson` — verified Krishna and NTR district geometries from APSAC WFS.
- `osm-roads-water.geojson` — OSM road and waterway vectors queried using the imported district geometries.
- `layer-manifest.json` — provider, date, licence, feature counts and SHA-256 metadata.

Do not manually draw or invent district boundary polygons. Reference geometry is not title evidence.
