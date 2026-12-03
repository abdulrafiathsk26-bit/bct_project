#!/usr/bin/env node
'use strict';

/**
 * Downloads verified APSSDI district polygons and an OSM road/water extract.
 * No data is imported automatically at server startup. Run explicitly after
 * reviewing the discovered WFS layer and its property schema.
 *
 * Usage:
 *   node scripts/import-gis-reference-data.js --discover
 *   node scripts/import-gis-reference-data.js --layer <workspace:featureType>
 *   node scripts/import-gis-reference-data.js --roads
 */
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

const ROOT = path.resolve(__dirname, '..');
const DATA = path.join(ROOT, 'data', 'gis');
const WFS_URL = 'https://apsac.ap.gov.in/geoserver/ows';
const WMS_CATALOGUE = 'https://apsac.ap.gov.in/?page_id=6966';
const OVERPASS_ENDPOINTS = [
  'https://overpass-api.de/api/interpreter',
  'https://overpass.kumi.systems/api/interpreter'
];
const args = process.argv.slice(2);
const arg = (name) => { const i = args.indexOf(name); return i >= 0 ? args[i + 1] : null; };
const has = (name) => args.includes(name);

async function fetchText(url, options = {}) {
  const response = await fetch(url, { ...options, headers: { 'User-Agent': 'LandRecordGISPrototype/1.0 (reference-data import)', ...(options.headers || {}) } });
  if (!response.ok) throw new Error(`${response.status} ${response.statusText} from ${url}`);
  return response.text();
}
async function fetchJson(url, options = {}) {
  const text = await fetchText(url, options);
  try { return JSON.parse(text); } catch { throw new Error(`Expected JSON from ${url}; received: ${text.slice(0, 180)}`); }
}
function xmlElements(xml, tag) {
  const escaped = tag.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  return [...xml.matchAll(new RegExp(`<(?:(?:[\\w.-]+):)?${escaped}\\b[^>]*>([\\s\\S]*?)<\\/(?:[\\w.-]+:)?${escaped}>`, 'gi'))].map(m => m[1]);
}
function xmlValue(xml, tag) {
  const found = xmlElements(xml, tag)[0];
  return found ? found.replace(/<[^>]+>/g, '').trim() : '';
}
function decodeXml(value) { return value.replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#39;/g, "'"); }
function safeGeometry(feature) {
  const g = feature?.geometry;
  if (!g || !['Polygon', 'MultiPolygon'].includes(g.type)) return false;
  const coords = g.type === 'Polygon' ? [g.coordinates] : g.coordinates;
  return Array.isArray(coords) && coords.length > 0 && coords.every(poly => Array.isArray(poly) && poly.length && poly.every(ring => Array.isArray(ring) && ring.length >= 4 && ring.every(c => Array.isArray(c) && Number.isFinite(+c[0]) && Number.isFinite(+c[1]) && Math.abs(+c[0]) <= 180 && Math.abs(+c[1]) <= 90) && ring[0][0] === ring[ring.length - 1][0] && ring[0][1] === ring[ring.length - 1][1]));
}
function normalize(value) { return String(value ?? '').normalize('NFKD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim(); }
function districtMatch(feature, district) {
  const target = normalize(district);
  return Object.values(feature.properties || {}).some(v => { const value = normalize(v); return value === target || value.replace(/\s+district$/, '') === target; });
}
function writeJson(file, value) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, JSON.stringify(value, null, 2) + '\n');
}
function sha256(value) { return crypto.createHash('sha256').update(value).digest('hex'); }

async function discover() {
  const url = `${WFS_URL}?service=WFS&version=2.0.0&request=GetCapabilities`;
  const xml = await fetchText(url);
  const types = xmlElements(xml, 'FeatureType').map(block => ({
    name: decodeXml(xmlValue(block, 'Name')),
    title: decodeXml(xmlValue(block, 'Title')),
    abstract: decodeXml(xmlValue(block, 'Abstract'))
  })).filter(x => x.name);
  const candidates = types.filter(x => /district|admin|boundary|boundar|distbnd/i.test(`${x.name} ${x.title} ${x.abstract}`));
  const wms = [
    'Andhra-DistrictBnd', 'Andhra-RoadNetwork', 'Andhra-NationalHighway', 'Andhra-StateHighway',
    'Andhra-MajorRiver', 'Andhra-River', 'Andhra-Reservoirs', 'Andhra-Tank', 'Andhra-InlandWaterways'
  ];
  const report = {
    generatedAt: new Date().toISOString(),
    wfsCapabilitiesUrl: url,
    wfsFeatureTypeCount: types.length,
    districtCandidates: candidates,
    wmsCatalogueUrl: WMS_CATALOGUE,
    wmsWorkspacesToInspect: wms.map(workspace => ({ workspace, capabilitiesUrl: `https://apsac.ap.gov.in/geoserver/${workspace}/wms?service=WMS&request=GetCapabilities` })),
    nextStep: 'Review the candidate layer names and choose the district-boundary FeatureType with --layer. Do not guess a layer name.'
  };
  writeJson(path.join(DATA, 'source-discovery.json'), report);
  console.log(JSON.stringify(report, null, 2));
}

async function discoverWmsLayers() {
  const workspaces = ['Andhra-DistrictBnd', 'Andhra-RoadNetwork', 'Andhra-NationalHighway', 'Andhra-StateHighway', 'Andhra-MajorRiver', 'Andhra-River', 'Andhra-Reservoirs', 'Andhra-Tank', 'Andhra-InlandWaterways'];
  const catalogue = [];
  for (const workspace of workspaces) {
    const url = `https://apsac.ap.gov.in/geoserver/${workspace}/wms?service=WMS&version=1.3.0&request=GetCapabilities`;
    try {
      const xml = await fetchText(url);
      const layers = [...xml.matchAll(/<(?:[\w.-]+:)?Layer\b[^>]*>([\s\S]*?)(?=<(?:[\w.-]+:)?Layer\b|<\/(?:[\w.-]+:)?Layer>)/gi)].map(m => ({ name: decodeXml(xmlValue(m[1], 'Name')), title: decodeXml(xmlValue(m[1], 'Title')) })).filter(x => x.name);
      catalogue.push({ workspace, url, status: 'AVAILABLE', layers });
    } catch (error) { catalogue.push({ workspace, url, status: 'UNAVAILABLE', error: error.message, layers: [] }); }
  }
  const report = { generatedAt: new Date().toISOString(), provider: 'APSAC/APSSDI', services: catalogue, note: 'WMS is a visual map service. Server-side symbology may not be recolourable from Leaflet; inspect actual layer styles and label content before enabling.' };
  writeJson(path.join(DATA, 'apsac-wms-catalogue.json'), report);
  console.log(JSON.stringify(report, null, 2));
}

async function importDistricts(layer) {
  if (!layer || !layer.includes(':')) throw new Error('Pass the exact workspace:FeatureType shown by --discover using --layer.');
  const params = new URLSearchParams({ service: 'WFS', version: '2.0.0', request: 'GetFeature', typeNames: layer, outputFormat: 'application/json', srsName: 'EPSG:4326' });
  const payload = await fetchJson(`${WFS_URL}?${params}`);
  const features = payload.features || payload.member || [];
  if (!Array.isArray(features) || !features.length) throw new Error(`No features returned for ${layer}. Inspect the WFS response and exact type name.`);
  const selected = [];
  for (const [district, regionId] of [['Krishna', 'REGION-01'], ['NTR', 'REGION-02']]) {
    const matches = features.filter(f => districtMatch(f, district));
    if (!matches.length) throw new Error(`No exact ${district} feature found in ${layer}. Properties: ${Object.keys(features[0].properties || {}).join(', ')}`);
    const invalid = matches.filter(f => !safeGeometry(f));
    if (invalid.length) throw new Error(`${matches.length} ${district} feature(s) found, but ${invalid.length} have unsupported/invalid polygon geometry.`);
    for (const feature of matches) selected.push({
      type: 'Feature', id: feature.id || null,
      properties: { ...(feature.properties || {}), regionId, districtName: district, source: 'APSAC/APSSDI WFS', sourceLayer: layer, importedAt: new Date().toISOString(), geometryRole: 'administrative-reference-not-title-evidence' },
      geometry: feature.geometry
    });
  }
  const collection = { type: 'FeatureCollection', name: 'Krishna and NTR district reference boundaries', crs: { type: 'name', properties: { name: 'urn:ogc:def:crs:OGC:1.3:CRS84' } }, features: selected };
  const serialized = JSON.stringify(collection, null, 2) + '\n';
  fs.mkdirSync(DATA, { recursive: true });
  fs.writeFileSync(path.join(DATA, 'districts.geojson'), serialized);
  const manifest = {
    generatedAt: new Date().toISOString(),
    administrativeBoundaries: { provider: 'Andhra Pradesh Space Applications Centre (APSAC/APSSDI)', layer, service: WFS_URL, licenseStatus: 'Provider reuse terms must be reviewed by project owner; planning/reference use only', sha256: sha256(serialized), features: selected.length, districts: ['Krishna', 'NTR'] },
    roads: { primary: 'OpenStreetMap via Overpass API', license: 'ODbL 1.0; attribution required; derived database share-alike may apply', imported: false },
    comparison: { apsacRoadNetwork: 'WMS layer advertised in official APSSDI catalogue; visual comparison only until a vector export and reuse terms are verified' },
    disclaimer: 'Reference GIS only. Not cadastral evidence, not proof of ownership, and not a legal district/title determination.'
  };
  writeJson(path.join(DATA, 'layer-manifest.json'), manifest);
  console.log(`Imported ${selected.length} validated district feature(s) to data/gis/districts.geojson`);
  console.log('Review data/gis/layer-manifest.json and the provider terms before using outside this prototype.');
}

function outerRings(feature) {
  const g = feature.geometry;
  const polygons = g.type === 'Polygon' ? [g.coordinates] : g.coordinates;
  return polygons.map(poly => poly[0]);
}
function toOverpassPoly(ring) {
  // Overpass poly uses latitude longitude pairs.
  return ring.map(([lon, lat]) => `${lat} ${lon}`).join(' ');
}
async function overpass(query) {
  let last;
  for (const endpoint of OVERPASS_ENDPOINTS) {
    try { return await fetchJson(endpoint, { method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, body: new URLSearchParams({ data: query }) }); }
    catch (e) { last = e; }
  }
  throw last || new Error('All Overpass endpoints failed.');
}
async function importRoads() {
  const boundaryFile = path.join(DATA, 'districts.geojson');
  if (!fs.existsSync(boundaryFile)) throw new Error('Import validated district boundaries first.');
  const boundaries = JSON.parse(fs.readFileSync(boundaryFile, 'utf8'));
  const result = new Map();
  const perDistrict = [];
  for (const district of ['Krishna', 'NTR']) {
    const boundary = boundaries.features.filter(f => f.properties?.districtName === district);
    if (!boundary.length) throw new Error(`District geometry missing for ${district}.`);
    const polys = boundary.flatMap(outerRings).map(toOverpassPoly);
    const clauses = polys.map(poly => `(way[highway](poly:"${poly}");way[waterway](poly:"${poly}");way[natural=water](poly:"${poly}");way[water](poly:"${poly}");)`).join('\n');
    const query = `[out:json][timeout:180];(${clauses});out body geom;`;
    const response = await overpass(query);
    const elements = response.elements || [];
    let roadCount = 0, waterCount = 0;
    for (const el of elements) {
      if (el.type !== 'way' || !Array.isArray(el.geometry) || el.geometry.length < 2) continue;
      const tags = el.tags || {};
      const isRoad = Boolean(tags.highway);
      const isWater = Boolean(tags.waterway || tags.natural === 'water' || tags.water);
      if (!isRoad && !isWater) continue;
      const coords = el.geometry.map(p => [p.lon, p.lat]);
      const key = `${el.id}`;
      const closedWaterArea = isWater && coords.length >= 4 && coords[0][0] === coords[coords.length - 1][0] && coords[0][1] === coords[coords.length - 1][1];
      const geometry = closedWaterArea ? { type: 'Polygon', coordinates: [coords] } : { type: 'LineString', coordinates: coords };
      const feature = { type: 'Feature', id: `osm-way-${el.id}`, properties: { osmId: el.id, source: 'OpenStreetMap', sourceLicense: 'ODbL-1.0', regionId: `REGION-0${district === 'Krishna' ? '1' : '2'}`, districtName: district, ...tags }, geometry };
      const prior = result.get(key);
      if (!prior) result.set(key, feature);
      else {
        prior.properties.districtName = 'Krishna; NTR';
        prior.properties.regionId = 'REGION-01; REGION-02';
      }
      if (isRoad) roadCount++;
      if (isWater) waterCount++;
    }
    perDistrict.push({ district, queriedWays: elements.length, roadFeatures: roadCount, waterwayFeatures: waterCount });
  }
  const collection = { type: 'FeatureCollection', name: 'OpenStreetMap roads and waterway lines for Krishna and NTR', features: [...result.values()] };
  const serialized = JSON.stringify(collection, null, 2) + '\n';
  fs.writeFileSync(path.join(DATA, 'osm-roads-water.geojson'), serialized);
  const manifestPath = path.join(DATA, 'layer-manifest.json');
  const manifest = fs.existsSync(manifestPath) ? JSON.parse(fs.readFileSync(manifestPath, 'utf8')) : {};
  manifest.roads = { provider: 'OpenStreetMap contributors via Overpass API', endpoints: OVERPASS_ENDPOINTS, license: 'ODbL 1.0', attribution: '© OpenStreetMap contributors', imported: true, importedAt: new Date().toISOString(), featureCount: result.size, sha256: sha256(serialized), perDistrict, notes: 'Road/waterway features are community-mapped and may be incomplete. Not an official road inventory.' };
  writeJson(manifestPath, manifest);
  console.log(JSON.stringify({ saved: path.join('data', 'gis', 'osm-roads-water.geojson'), featureCount: result.size, perDistrict, sha256: manifest.roads.sha256 }, null, 2));
}

(async () => {
  try {
    if (has('--discover')) await discover();
    else if (has('--layer')) await importDistricts(arg('--layer'));
    else if (has('--roads')) await importRoads();
    else if (has('--wms-discover')) await discoverWmsLayers();
    else {
      console.log('Usage: node scripts/import-gis-reference-data.js --discover | --layer <workspace:featureType> | --wms-discover | --roads');
      process.exitCode = 2;
    }
  } catch (error) {
    console.error(`GIS reference-data import failed: ${error.message}`);
    process.exitCode = 1;
  }
})();
