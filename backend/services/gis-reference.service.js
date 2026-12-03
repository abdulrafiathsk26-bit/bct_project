'use strict';
const fs = require('fs');
const path = require('path');
const DATA_DIR = path.resolve(__dirname, '../../data/gis');

function readCollection(fileName) {
  const file = path.join(DATA_DIR, fileName);
  if (!fs.existsSync(file)) return null;
  try {
    const value = JSON.parse(fs.readFileSync(file, 'utf8'));
    return value && value.type === 'FeatureCollection' && Array.isArray(value.features) ? value : null;
  } catch (error) {
    console.error(`Unable to read GIS reference file ${fileName}:`, error.message);
    return null;
  }
}
function readManifest() {
  const file = path.join(DATA_DIR, 'layer-manifest.json');
  if (!fs.existsSync(file)) return null;
  try { return JSON.parse(fs.readFileSync(file, 'utf8')); }
  catch (error) { console.error('Unable to read GIS layer manifest:', error.message); return null; }
}
function getReferenceLayers(regionId = null) {
  const wmsFile = path.join(DATA_DIR, 'apsac-wms-catalogue.json');
  let apsacWmsCatalogue = null;
  if (fs.existsSync(wmsFile)) { try { apsacWmsCatalogue = JSON.parse(fs.readFileSync(wmsFile, 'utf8')); } catch (_) { apsacWmsCatalogue = null; } }
  const districts = readCollection('districts.geojson');
  const roads = readCollection('osm-roads-water.geojson');
  const filter = collection => collection ? {
    ...collection,
    features: collection.features.filter(feature => !regionId || String(feature.properties?.regionId || '').split(';').map(v => v.trim()).includes(regionId) || String(feature.properties?.districtName || '').split(';').map(v => v.trim()).includes(regionId === 'REGION-01' ? 'Krishna' : regionId === 'REGION-02' ? 'NTR' : '__none__'))
  } : null;
  return {
    status: districts ? 'BOUNDARIES_IMPORTED' : 'BOUNDARIES_NOT_IMPORTED',
    geofenceAvailable: Boolean(districts),
    districts: filter(districts),
    roadsAndWater: filter(roads),
    apsacWmsCatalogue,
    manifest: readManifest(),
    disclaimer: 'Reference GIS layers are for visual and planning assistance only. They are not cadastral evidence or proof of land ownership.'
  };
}
module.exports = { getReferenceLayers };
