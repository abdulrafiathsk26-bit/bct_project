#!/usr/bin/env node
'use strict';
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const dir = path.resolve(__dirname, '../data/gis');
const errors = [];
const read = name => JSON.parse(fs.readFileSync(path.join(dir, name), 'utf8'));
const hash = value => crypto.createHash('sha256').update(value).digest('hex');
function geometryValid(g) {
  if (!g || !['Polygon', 'MultiPolygon'].includes(g.type)) return false;
  const polygons = g.type === 'Polygon' ? [g.coordinates] : g.coordinates;
  return polygons.length > 0 && polygons.every(poly => poly.length > 0 && poly.every(ring => ring.length >= 4 && ring.every(c => Number.isFinite(c[0]) && Number.isFinite(c[1]) && Math.abs(c[0]) <= 180 && Math.abs(c[1]) <= 90) && cEqual(ring[0], ring[ring.length - 1])));
}
function cEqual(a, b) { return a[0] === b[0] && a[1] === b[1]; }
if (!fs.existsSync(path.join(dir, 'districts.geojson'))) {
  console.error('BLOCKED: data/gis/districts.geojson is not imported. Run the APSAC discovery/import steps in GIS-INSTALL.md first.');
  process.exit(2);
}
const districts = read('districts.geojson');
if (districts.type !== 'FeatureCollection') errors.push('District file is not a FeatureCollection.');
const names = new Set((districts.features || []).map(f => f.properties?.districtName));
for (const name of ['Krishna', 'NTR']) if (!names.has(name)) errors.push(`Missing exact district: ${name}`);
for (const feature of districts.features || []) if (!geometryValid(feature.geometry)) errors.push(`Invalid district polygon: ${feature.properties?.districtName || feature.id || 'unknown'}`);
const manifest = read('layer-manifest.json');
const boundaryBytes = fs.readFileSync(path.join(dir, 'districts.geojson'));
if (manifest.administrativeBoundaries?.sha256 !== hash(boundaryBytes)) errors.push('District SHA-256 does not match layer-manifest.json.');
if (!fs.existsSync(path.join(dir, 'osm-roads-water.geojson'))) errors.push('OSM roads/water GeoJSON is missing.');
else {
  const roadsBytes = fs.readFileSync(path.join(dir, 'osm-roads-water.geojson'));
  const roads = JSON.parse(roadsBytes.toString('utf8'));
  const features = roads.features || [];
  const roadCount = features.filter(f => f.properties?.highway).length;
  const waterCount = features.filter(f => f.properties?.waterway || f.properties?.natural === 'water' || f.properties?.water).length;
  if (!roadCount) errors.push('No OSM highway features found.');
  if (!waterCount) errors.push('No OSM water/waterway features found.');
  if (manifest.roads?.sha256 !== hash(roadsBytes)) errors.push('OSM SHA-256 does not match layer-manifest.json.');
  console.log(`OSM features: ${features.length}; road-tagged: ${roadCount}; water-tagged: ${waterCount}`);
}
if (errors.length) { console.error('GIS DATA CHECK FAILED:\n- ' + errors.join('\n- ')); process.exit(1); }
console.log(`GIS data checks passed. District features: ${districts.features.length}. District names: ${[...names].join(', ')}.`);
console.log('Reminder: successful geometry validation does not establish cadastral/legal authority or completeness.');
