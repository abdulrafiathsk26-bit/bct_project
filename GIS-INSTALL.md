# GIS reference-layer update (V2-safe)

This update adds a **reference-data import workflow** and map overlays. It does not redeploy, compile, replace, or modify the deployed V2 smart-contract artifacts. It does not replace the live SQLite database.

## What is included

- APSAC/APSSDI WFS capability discovery for the actual district-boundary feature type.
- APSAC/APSSDI WMS capability discovery for district, road/highway and water service layers.
- An explicit district import step. The importer accepts only exact Krishna and NTR feature matches and Polygon/MultiPolygon geometry in WGS84.
- OpenStreetMap road and waterway selection using imported district polygons through Overpass API (ways crossing the boundary may retain their full geometry). OSM data is saved locally as GeoJSON.
- A read-only `/api/gis/reference-data` endpoint. Missing data is reported as `BOUNDARIES_NOT_IMPORTED`; the application does not invent boundaries.
- District geofence checks for new/updated zones and new parcel validation once real district geometry is imported.
- Existing zones are preserved. Existing zones outside the imported boundary are reported as `OUTSIDE_DISTRICT`; their geometry is not rewritten or deleted.
- Label-free map fallback behaviour; no OSM standard labelled basemap fallback is used.
- District palette, land-use zone colours, dark road lines and dark-blue water features.

## Important source and licence notes

1. **OpenStreetMap** is licensed under ODbL 1.0. Display attribution is included in the map. If you redistribute a derived database, review the ODbL share-alike requirements. Source: https://www.openstreetmap.org/copyright and https://www.geofabrik.de/en/data/download.html
2. **APSAC/APSSDI** is used as an Andhra Pradesh administrative/planning reference. The official catalogue advertises district-boundary and road/water WMS services. Its planning-service disclaimer means these layers are not title/cadastral evidence. Review provider terms before public redistribution.
3. WMS is a rendered image service. The project discovers exact layer names but does not assume its provider-side colours can be recoloured by Leaflet. The OSM local vector layer supplies the intended dark road/water styling.
4. Google Maps content is not scraped or copied. Access to a Google map does not grant rights to extract its road geometry.

## Import steps (Windows PowerShell)

Run these commands from the project root after installing the existing project's dependencies (`npm install`). The commands make outbound HTTPS requests and therefore need internet access.

```powershell
# 1. Discover actual district-boundary WFS feature types
npm run gis:discover

# 2. Discover exact APSAC WMS layer names and service availability
npm run gis:wms-discover

# 3. Open data/gis/source-discovery.json and choose the exact district-boundary
#    feature type. Do not guess this value.
# Replace the example below with the exact discovered workspace:typename.
npm run gis:import-districts -- --layer "WORKSPACE:EXACT_FEATURE_TYPE"

# 4. Import OSM road/water features selected using the imported district polygons
npm run gis:import-roads
```

The first two steps produce `data/gis/source-discovery.json` and `data/gis/apsac-wms-catalogue.json`. The third produces `data/gis/districts.geojson` and `data/gis/layer-manifest.json`. The fourth produces `data/gis/osm-roads-water.geojson` and updates the manifest.

If the APSAC WFS service returns no exact Krishna/NTR records, stop and inspect the returned property names and layer. Do not substitute approximate district rectangles. If Overpass returns a timeout, retry later or use the alternate endpoint configured in the importer. The source data may still be incomplete because OSM is community mapped.

## Existing database and V2 protection

- Back up the live `database/land_records.db` before installing any project update.
- Do not copy the database from this package over the live database.
- Do not run `npm run contract:deploy`, `npm run contract:compile`, or any deployment script as part of this GIS update.
- Existing land, zone, lease and audit rows are retained. The importer only writes files under `data/gis/`.
- Do not manually repair or delete the historic `palli` zone. Once district polygons are imported, the app marks any out-of-district historic zone for review; new operations are geofenced.

## Map behaviour

- Krishna: orange outline and light-orange district fill.
- NTR: cyan/blue outline and light-cyan district fill.
- Zone colours: residential orange, commercial violet, industrial slate, agricultural green, private rose.
- Roads: dark charcoal; major road classes are slightly heavier.
- Water: dark blue; closed water-area ways are filled, mapped waterways are drawn as lines.
- No building footprints, POIs, village/mandal/locality labels or other place labels are intentionally added.

## Verification checklist

After importing, restart the backend and check:

- `GET /api/gis/reference-data?regionId=REGION-01`
- `GET /api/gis/reference-data?regionId=REGION-02`
- Both responses should report `BOUNDARIES_IMPORTED`, `geofenceAvailable: true`, and a district feature.
- `roadsAndWater.features` should include road features (`highway`) and water features (`waterway`, `natural=water`, or `water`) for the requested district.
- Check the map at district scale and at a local zoom. Compare APSAC WMS layers visually through the generated catalogue; do not treat visual similarity as legal validation.
- Confirm the existing zone, land, lease and audit row counts are unchanged.

The source importer records retrieval timestamps and SHA-256 hashes in `data/gis/layer-manifest.json`. It does not claim the datasets are complete or legally authoritative.
