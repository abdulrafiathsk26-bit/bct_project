'use strict';
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const args = process.argv.slice(2);
function arg(k) { const i = args.indexOf(k); return i >= 0 ? args[i + 1] : null; }
const rawDir = arg('--raw-dir');
const districtDir = arg('--district-dir');
if (!rawDir || !districtDir) { console.error('Usage: node prepare-gis-reference-data.js --raw-dir <dir> --district-dir <dir>'); process.exit(2); }
const root = process.cwd();
const outDir = path.join(root, 'data', 'gis');
const norm = v => String(v ?? '').normalize('NFKD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim().replace(/\s+district$/, '');
const sha = s => crypto.createHash('sha256').update(s).digest('hex');
const isGeo = g => {
  if (!g || !['Polygon','MultiPolygon'].includes(g.type)) return false;
  const polys = g.type === 'Polygon' ? [g.coordinates] : g.coordinates;
  return polys.length > 0 && polys.every(p => p.length > 0 && p.every(r => r.length >= 4 && r.every(c => Array.isArray(c) && Number.isFinite(+c[0]) && Number.isFinite(+c[1]) && Math.abs(+c[0]) <= 180 && Math.abs(+c[1]) <= 90) && r[0][0] === r[r.length-1][0] && r[0][1] === r[r.length-1][1]));
};
function walk(dir) {
  let all=[];
  for (const ent of fs.readdirSync(dir,{withFileTypes:true})) {
    const p=path.join(dir,ent.name);
    if (ent.isDirectory()) all=all.concat(walk(p));
    else if (/\.(geojson|json)$/i.test(ent.name)) all.push(p);
  }
  return all;
}
function getFeatures(obj) {
  if (obj?.type === 'FeatureCollection' && Array.isArray(obj.features)) return obj.features;
  if (obj?.type === 'Feature') return [obj];
  return [];
}
function matchDistrict(feature, name) {
  return Object.values(feature.properties || {}).some(v => typeof v === 'string' && norm(v) === norm(name));
}
function osmWayToFeature(el, district) {
  if (el.type !== 'way' || !Array.isArray(el.geometry) || el.geometry.length < 2) return null;
  const tags = el.tags || {};
  const isRoad = !!tags.highway;
  const isWaterLine = !!tags.waterway;
  const isWaterArea = tags.natural === 'water' || tags.water || tags.landuse === 'reservoir';
  if (!isRoad && !isWaterLine && !isWaterArea) return null;
  const coords = el.geometry.map(p => [Number(p.lon), Number(p.lat)]);
  if (coords.some(c => !Number.isFinite(c[0]) || !Number.isFinite(c[1]) || Math.abs(c[0]) > 180 || Math.abs(c[1]) > 90)) return null;
  const closed = coords.length >= 4 && coords[0][0] === coords.at(-1)[0] && coords[0][1] === coords.at(-1)[1];
  const geometry = isWaterArea && closed ? { type: 'Polygon', coordinates: [coords] } : { type: 'LineString', coordinates: coords };
  return { type:'Feature', id:`osm-way-${el.id}`, properties:{ osmId:el.id, districtName:district, regionId:district==='Krishna'?'REGION-01':'REGION-02', source:'OpenStreetMap', sourceLicense:'ODbL-1.0', ...tags }, geometry };
}
try {
  const candidates = walk(districtDir);
  if (!candidates.length) throw new Error('No GeoJSON/JSON file found inside the extracted GSI district archive.');
  const sourceFeatures=[];
  for (const file of candidates) {
    let parsed;
    try { parsed=JSON.parse(fs.readFileSync(file,'utf8').replace(/^\uFEFF/,'')); } catch { continue; }
    sourceFeatures.push(...getFeatures(parsed).map(f=>({...f,__sourceFile:file})));
  }
  if (!sourceFeatures.length) throw new Error('The GSI archive contains no readable GeoJSON FeatureCollection.');
  const selected=[];
  for (const [name, regionId] of [['Krishna','REGION-01'],['NTR','REGION-02']]) {
    const matches=sourceFeatures.filter(f=>matchDistrict(f,name));
    if (!matches.length) {
      const sample=Object.keys(sourceFeatures[0].properties||{}).join(', ');
      throw new Error(`No exact ${name} feature found in the GSI district dataset. First feature properties: ${sample}`);
    }
    const invalid=matches.filter(f=>!isGeo(f.geometry));
    if (invalid.length) throw new Error(`${name}: ${invalid.length} matching feature(s) have invalid or unsupported polygon geometry.`);
    for (const f of matches) {
      const p={...(f.properties||{})};
      delete p.__sourceFile;
      selected.push({type:'Feature',id:f.id||null,properties:{...p,regionId,districtName:name,source:'Geological Survey of India via National Water Data Portal',sourceDatasetUpdated:'2025-05-05',geometryRole:'administrative-reference-not-title-evidence'},geometry:f.geometry});
    }
  }
  const districtCollection={type:'FeatureCollection',name:'Krishna and NTR reference district boundaries',features:selected};
  fs.mkdirSync(outDir,{recursive:true});
  const districtText=JSON.stringify(districtCollection,null,2)+'\n';
  fs.writeFileSync(path.join(outDir,'districts.geojson'),districtText);

  const osmFeatures=new Map();
  const counts=[];
  for (const name of ['Krishna','NTR']) {
    const file=path.join(rawDir,`osm-${name.toLowerCase()}.json`);
    if (!fs.existsSync(file)) throw new Error(`Missing raw OSM download: ${file}`);
    const data=JSON.parse(fs.readFileSync(file,'utf8').replace(/^\uFEFF/,''));
    if (data.remark) throw new Error(`OSM ${name} response contains an error: ${data.remark}`);
    let roads=0, waters=0;
    for (const el of data.elements||[]) {
      const f=osmWayToFeature(el,name);
      if (!f) continue;
      osmFeatures.set(String(el.id),f);
      if (f.properties.highway) roads++;
      if (f.properties.waterway || f.properties.natural==='water' || f.properties.water || f.properties.landuse==='reservoir') waters++;
    }
    counts.push({district:name,rawElements:(data.elements||[]).length,roadWays:roads,waterFeatures:waters,osmBaseTimestamp:data.osm3s?.timestamp_osm_base||null});
  }
  if (!osmFeatures.size) throw new Error('No road or water features were converted from OSM responses.');
  const osmCollection={type:'FeatureCollection',name:'OSM roads and water features for Krishna and NTR',features:[...osmFeatures.values()]};
  const osmText=JSON.stringify(osmCollection,null,2)+'\n';
  fs.writeFileSync(path.join(outDir,'osm-roads-water.geojson'),osmText);

  const manifest={generatedAt:new Date().toISOString(),administrativeBoundaries:{provider:'Geological Survey of India via NWIC',datasetLastUpdated:'2025-05-05',sourceUrl:'https://nwdp.nwic.gov.in/dataset/district-boundary',licenseLabel:'NWIC metadata says Other (Open); verify exact reuse terms before redistribution',features:selected.length,districts:['Krishna','NTR'],sha256:sha(districtText),role:'reference geometry only; not cadastral or title evidence'},roadsAndWater:{provider:'OpenStreetMap contributors via Overpass API',license:'ODbL 1.0',attribution:'© OpenStreetMap contributors',features:osmFeatures.size,sha256:sha(osmText),perDistrict:counts,limitations:'Community-mapped coverage may be incomplete. OSM ways only; relation-only multipolygons are not converted in this initial extract.'},independentWaterReference:{provider:'Central Water Commission via NWIC',sourceUrl:'https://nwdp.nwic.gov.in/dataset/river-line',downloadedRawFile:'data/gis/raw/river_network.geojson',datasetLastUpdated:'2025-11-17',importedAsOverlay:false,reason:'Keep source intact until its CRS, schema and spatial subset are validated.'},apsac:{status:'Not used in automated import because tested GeoServer endpoints returned HTTP 404 and ArcGIS REST returned HTTP 403; AP Road Information dashboard remains a manual comparison source.'},validation:{districtGeometryChecked:'Polygon/MultiPolygon, WGS84 coordinate ranges, closed rings',databaseModified:false,blockchainModified:false},disclaimer:'All layers are for prototype planning/reference display only and must not be treated as proof of land ownership or legally authoritative cadastral boundaries.'};
  fs.writeFileSync(path.join(outDir,'layer-manifest.json'),JSON.stringify(manifest,null,2)+'\n');
  console.log(JSON.stringify({districtFeatures:selected.length,osmFeatures:osmFeatures.size,perDistrict:counts,outputs:['data/gis/districts.geojson','data/gis/osm-roads-water.geojson','data/gis/layer-manifest.json'],databaseModified:false,blockchainModified:false},null,2));
} catch(e) { console.error(`GIS preparation failed: ${e.message}`); process.exit(1); }
