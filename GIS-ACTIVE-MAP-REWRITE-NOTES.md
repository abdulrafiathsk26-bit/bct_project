# GIS active-map rewrite patch

## What changed

- `backend/services/gis.service.js`
  - `/api/gis/map-data` now returns ACTIVE zones only.
  - Parcels are returned only when their parent zone is ACTIVE.
  - INACTIVE, REJECTED and CANCELLED parcels are excluded.
  - Parcels with polygon GeoJSON are mapped as polygons; legacy rows with valid latitude/longitude are mapped as point markers.
  - Rows without usable geometry/coordinates are counted in `unmappedParcels` rather than silently disappearing.

- `frontend/app.js`
  - Both existing Leaflet GIS views now draw all returned active zones and parcels together.
  - Supervisor map opens with all zones visible initially; the existing district selector continues to filter the view when changed.
  - Registered parcels use a stronger cyan/blue outline and fill; zones use distinct region-colour fills and heavier boundaries.
  - OpenStreetMap Standard is the primary basemap for roads, waterways, and land-cover context, with Esri Light Gray as fallback.
  - District GeoJSON is loaded into a separate, non-interactive Leaflet pane. It is not part of either Leaflet.Draw editable FeatureGroup.
  - Supervisor zone drawing/editing and Officer parcel drawing/editing controls remain separate from read-only overlays.

- `frontend/style.css`
  - Adds a compact map legend and clearer tooltips.

- `scripts/fetch-district-boundaries.ps1`
  - Downloads Krishna and NTR OSM relation geometry after checking the live OSM relation name and administrative tags.
  - Creates `frontend/data/gis/districts.geojson`.

## Required one-time boundary-data step

Run from the project root:

```powershell
powershell -ExecutionPolicy Bypass -File .\scripts\fetch-district-boundaries.ps1
```

Then refresh the frontend. If the OSM relation check fails, do not bypass it or use a fabricated boundary. Review the current relation IDs and update the script only after verification.

## Validation performed

- `node --check backend/services/gis.service.js` — passed.
- `node --check frontend/app.js` — passed.
- Runtime service test against an isolated copy of the project database, with `palli` and its child parcels marked INACTIVE — returned 2 active zones and 1 visible parcel; `palli` and its parcels were absent.
- This is a source/runtime test, not a browser end-to-end test against the user's local running server/database.

## Data and licence note

The current D_READY_SAFETY source archive did not contain a current Krishna/NTR district GeoJSON. The boundary fetch script uses OpenStreetMap reference outlines, validates the relation metadata, and keeps the result read-only. These outlines are not government-certified cadastral or survey boundaries. OpenStreetMap data is © OpenStreetMap contributors and is available under ODbL; preserve attribution and comply with the licence.
