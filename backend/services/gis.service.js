
const db = require("../../database/database");
const turf = require("@turf/turf");
const fs = require("fs");
const path = require("path");
const crypto = require("crypto");
const {
    createLeaseOnBlockchain,
    renewLeaseOnBlockchain,
    terminateLeaseOnBlockchain,
    finalizeLeaseExpiryOnBlockchain
} = require("./blockchain.service");

const LAND_USE_CATALOGUE = {
    RESIDENTIAL: [
        "HOUSING",
        "APARTMENT",
        "RESIDENTIAL_PLOT"
    ],
    COMMERCIAL: [
        "RETAIL",
        "OFFICE",
        "COMMERCIAL_COMPLEX"
    ],
    INDUSTRIAL: [
        "WAREHOUSE",
        "LIGHT_MANUFACTURING",
        "INDUSTRIAL_PLOT"
    ],
    AGRICULTURAL: [
        "CROP_FARMING",
        "ORCHARD",
        "AGRI_PLOT"
    ],
    PRIVATE: [
        "PRIVATE_ESTATE",
        "RESTRICTED_HOLDING"
    ]
};

const DISTRICT_LGD_BY_REGION = {
    "REGION-01": 510,
    "REGION-02": 749
};

let districtFeaturesCache = null;

function getDistrictFeatures() {
    if (districtFeaturesCache) {
        return districtFeaturesCache;
    }

    const candidates = [];

    for (const start of [process.cwd(), __dirname]) {
        let directory = path.resolve(start);

        for (let depth = 0; depth < 8; depth += 1) {
            candidates.push(
                path.join(
                    directory,
                    "frontend",
                    "data",
                    "gis",
                    "districts.geojson"
                )
            );

            const parent = path.dirname(directory);

            if (parent === directory) break;

            directory = parent;
        }
    }

    const filePath = [...new Set(candidates)]
        .find(candidate => fs.existsSync(candidate));

    if (!filePath) {
        throw new Error(
            "District boundary file is unavailable."
        );
    }

    const parsed = JSON.parse(
        fs.readFileSync(filePath, "utf8")
    );

    const features =
        parsed.type === "FeatureCollection"
            ? parsed.features
            : parsed.type === "Feature"
                ? [parsed]
                : [];

    if (!features.length) {
        throw new Error(
            "District GeoJSON contains no features."
        );
    }

    districtFeaturesCache = features;

    return features;
}

function assertPolygonInsideRegion(polygon, regionId) {
    const expectedLGD =
        DISTRICT_LGD_BY_REGION[regionId];

    if (!expectedLGD) {
        throw new Error(
            "No district boundary is configured for this region."
        );
    }

    const district = getDistrictFeatures().find(
        feature =>
            Number(feature.properties?.district_lgd) === expectedLGD
    );

    if (!district) {
        throw new Error(
            "Selected district boundary was not found."
        );
    }

    if (!turf.booleanWithin(polygon, district)) {
        throw new Error(
            "The complete zone must be inside the selected district."
        );
    }
}


function fail(message, statusCode = 400) {
    const error = new Error(message);
    error.statusCode = statusCode;
    throw error;
}

function makeId(prefix) {
    return `${prefix}-${crypto.randomUUID()}`;
}

function now() {
    return new Date().toISOString();
}

function parseGeoJSON(value, fieldName = "geojson") {
    let geometry = value;
    if (typeof geometry === "string") {
        try { geometry = JSON.parse(geometry); }
        catch { fail(`${fieldName} must contain valid JSON.`); }
    }
    if (geometry && geometry.type === "Feature") geometry = geometry.geometry;
    if (!geometry || !["Polygon", "MultiPolygon"].includes(geometry.type)) {
        fail(`${fieldName} must be a GeoJSON Polygon or MultiPolygon.`);
    }

    let feature;
    try { feature = turf.feature(geometry); }
    catch { fail(`${fieldName} is not valid polygon geometry.`); }
    if (typeof turf.booleanValid === "function" && !turf.booleanValid(feature)) {
        fail(`${fieldName} has invalid polygon geometry.`);
    }

    const polygons = geometry.type === "Polygon" ? [geometry.coordinates] : geometry.coordinates;
    if (!Array.isArray(polygons) || polygons.length === 0) fail(`${fieldName} has no polygon coordinates.`);
    for (const polygon of polygons) {
        if (!Array.isArray(polygon) || polygon.length === 0) fail(`${fieldName} contains an empty polygon.`);
        for (const ring of polygon) {
            if (!Array.isArray(ring) || ring.length < 4) fail(`${fieldName} contains an invalid polygon ring.`);
            for (const coordinate of ring) {
                if (!Array.isArray(coordinate) || coordinate.length < 2 ||
                    !Number.isFinite(Number(coordinate[0])) || !Number.isFinite(Number(coordinate[1]))) {
                    fail(`${fieldName} contains an invalid coordinate.`);
                }
                const longitude = Number(coordinate[0]);
                const latitude = Number(coordinate[1]);
                if (longitude < -180 || longitude > 180 || latitude < -90 || latitude > 90) {
                    fail(`${fieldName} coordinates must use WGS84 longitude/latitude.`);
                }
            }
        }
    }
    return feature;
}

function geometryHash(feature) {
    return crypto
        .createHash("sha256")
        .update(JSON.stringify(feature.geometry))
        .digest("hex");
}

function getActorRegion(actor, requestedRegionId = null) {
    if (actor.role === "LAND_ADMIN_OFFICER") {
        if (!actor.regionId) {
            fail("Officer does not have an assigned region.", 403);
        }

        if (
            requestedRegionId &&
            requestedRegionId !== actor.regionId
        ) {
            fail("Officer cannot access another region.", 403);
        }

        return actor.regionId;
    }

    if (actor.role === "SUPERVISORY_AUTHORITY") {
        if (actor.regionId) {
            if (
                requestedRegionId &&
                requestedRegionId !== actor.regionId
            ) {
                fail("Supervisor cannot manage another region.", 403);
            }

            return actor.regionId;
        }

        if (!requestedRegionId) {
            fail("A region ID is required for this system-wide supervisor.");
        }

        return requestedRegionId;
    }

    fail("Your role is not authorized for GIS operations.", 403);
}

function requireSupervisor(actor) {
    if (
        !actor ||
        actor.role !== "SUPERVISORY_AUTHORITY" ||
        actor.status !== "ACTIVE"
    ) {
        fail("Only an active Supervisory Authority can perform this action.", 403);
    }
}

function requireOfficer(actor) {
    if (
        !actor ||
        actor.role !== "LAND_ADMIN_OFFICER" ||
        actor.status !== "ACTIVE"
    ) {
        fail("Only an active Land Administration Officer can perform this action.", 403);
    }
}

function getRegion(regionId) {
    const region = db.prepare(`
        SELECT region_id AS regionId, name, status
        FROM regions
        WHERE region_id = ?
    `).get(regionId);

    if (!region || region.status !== "ACTIVE") {
        fail("The selected region does not exist or is not active.", 404);
    }

    return region;
}

function getZoneRow(zoneId) {
    const zone = db.prepare(`
        SELECT
            zone_id AS zoneId,
            region_id AS regionId,
            zone_name AS zoneName,
            allowed_land_type AS allowedLandType,
            lease_policy AS leasePolicy,
            status,
            geojson,
            max_zone_area_sqm AS maxZoneAreaSqm,
            min_parcel_area_sqm AS minParcelAreaSqm,
            max_parcel_area_sqm AS maxParcelAreaSqm,
            geometry_hash AS geometryHash,
            geometry_version AS geometryVersion,
            created_by AS createdBy,
            updated_by AS updatedBy,
            created_at AS createdAt,
            updated_at AS updatedAt
        FROM zones
        WHERE zone_id = ?
    `).get(zoneId);

    return zone || null;
}

function assertZoneRegion(zone, actor) {
    if (
        actor.role === "LAND_ADMIN_OFFICER" &&
        actor.regionId !== zone.regionId
    ) {
        fail("This zone is outside the officer's assigned region.", 403);
    }

    if (
        actor.role === "SUPERVISORY_AUTHORITY" &&
        actor.regionId &&
        actor.regionId !== zone.regionId
    ) {
        fail("This zone is outside the supervisor's assigned region.", 403);
    }
}

function validateLandClassification(allowedLandType, landType, landUseType) {
    const normalizedType = String(landType || "").trim().toUpperCase();
    const normalizedUse = String(landUseType || "").trim().toUpperCase();

    if (normalizedType !== allowedLandType) {
        fail(`This zone permits ${allowedLandType} land only.`, 409);
    }

    const allowedUses = LAND_USE_CATALOGUE[allowedLandType];

    if (!allowedUses) {
        fail("The zone has an unsupported land classification.", 409);
    }

    if (!allowedUses.includes(normalizedUse)) {
        fail(
            `Land use ${normalizedUse} is not permitted for ${allowedLandType}.`,
            409
        );
    }

    return {
        landType: normalizedType,
        landUseType: normalizedUse
    };
}

function getStoredLandGeometry(row) {
    if (!row.geojson) {
        return null;
    }

    try {
        return parseGeoJSON(row.geojson, "Stored parcel geometry");
    } catch (error) {
        console.warn(
            `Skipping invalid stored geometry for land ${row.land_id}:`,
            error.message
        );
        return null;
    }
}

// ------------------------------------------------------
// CREATE ZONE
// ------------------------------------------------------


function createZone(actor, payload = {}) {
    requireSupervisor(actor);

    const regionId = getActorRegion(actor, payload.regionId);
    getRegion(regionId);

    const zoneName = String(payload.zoneName || "").trim();

    const allowedLandType = String(
        payload.allowedLandType || ""
    ).trim().toUpperCase();

    const leasePolicy = String(
        payload.leasePolicy || "ALLOWED"
    ).trim().toUpperCase();

    // -----------------------------------------
    // BASIC VALIDATION
    // -----------------------------------------

    if (!zoneName) {
        fail("Zone name is required.");
    }

    if (!LAND_USE_CATALOGUE[allowedLandType]) {
        fail("Unsupported allowed land type.");
    }

    if (!["ALLOWED", "BANNED"].includes(leasePolicy)) {
        fail("Lease policy must be ALLOWED or BANNED.");
    }

    // -----------------------------------------
    // AREA LIMIT VALIDATION
    // Values received from frontend are SQ_M.
    // -----------------------------------------

    const maxZoneAreaSqm = Number(payload.maxZoneAreaSqm);
    const minParcelAreaSqm = Number(payload.minParcelAreaSqm);
    const maxParcelAreaSqm = Number(payload.maxParcelAreaSqm);

    if (
        !Number.isFinite(maxZoneAreaSqm) ||
        !Number.isFinite(minParcelAreaSqm) ||
        !Number.isFinite(maxParcelAreaSqm) ||
        maxZoneAreaSqm <= 0 ||
        minParcelAreaSqm <= 0 ||
        maxParcelAreaSqm <= 0
    ) {
        fail("Zone maximum, parcel minimum and parcel maximum areas must be positive.");
    }
    if (minParcelAreaSqm > maxParcelAreaSqm) {
        fail("Minimum parcel area cannot exceed maximum parcel area.");
    }
    if (maxParcelAreaSqm > maxZoneAreaSqm) {
        fail("Maximum parcel area cannot exceed maximum zone area.");
    }

    // -----------------------------------------
    // POLYGON VALIDATION
    // -----------------------------------------

    const polygon = parseGeoJSON(payload.geojson);

    // Zone must be completely inside its district.
    assertPolygonInsideRegion(polygon, regionId);

    // Turf returns square metres.
    const calculatedZoneArea = turf.area(polygon);

    if (
        !Number.isFinite(calculatedZoneArea) ||
        calculatedZoneArea <= 0
    ) {
        fail("Zone boundary has an invalid area.");
    }

    if (minParcelAreaSqm > calculatedZoneArea) {
        fail("Minimum parcel area cannot exceed the actual drawn zone area.");
    }

    // Enforce configured maximum zone area.
    if (calculatedZoneArea > maxZoneAreaSqm) {
        fail(
            "Zone boundary exceeds the configured maximum zone area.",
            409
        );
    }

    // Additional absolute safety ceiling.
    // 500,000,000 square metres = 500 kmÂ².
    if (calculatedZoneArea > 500_000_000) {
        fail(
            "Zone boundary exceeds the 500 kmÂ² safety ceiling.",
            409
        );
    }

    // -----------------------------------------
    // CREATE ZONE RECORD
    // -----------------------------------------

    const hash = geometryHash(polygon);
    const timestamp = now();
    const zoneId = makeId("ZONE");

    db.prepare(`
        INSERT INTO zones (
            zone_id,
            region_id,
            zone_name,
            allowed_land_type,
            lease_policy,
            status,
            geojson,
            max_zone_area_sqm,
            min_parcel_area_sqm,
            max_parcel_area_sqm,
            geometry_hash,
            geometry_version,
            created_by,
            updated_by,
            created_at,
            updated_at
        )
        VALUES (
            ?, ?, ?, ?, ?, 'ACTIVE', ?,
            ?, ?, ?, ?, 1, ?, ?, ?, ?
        )
    `).run(
        zoneId,
        regionId,
        zoneName,
        allowedLandType,
        leasePolicy,
        JSON.stringify(polygon.geometry),
        maxZoneAreaSqm,
        minParcelAreaSqm,
        maxParcelAreaSqm,
        hash,
        actor.userId,
        actor.userId,
        timestamp,
        timestamp
    );

    // -----------------------------------------
    // AUDIT EVENT
    // -----------------------------------------

    db.prepare(`
        INSERT INTO audit_events (
            entity_type,
            entity_id,
            action,
            performed_by,
            details,
            created_at
        )
        VALUES (?, ?, ?, ?, ?, ?)
    `).run(
        "GIS_ZONE",
        zoneId,
        "ZONE_CREATED",
        actor.userId,
        JSON.stringify({
            regionId,
            zoneName,
            allowedLandType,
            leasePolicy,
            maxZoneAreaSqm,
            minParcelAreaSqm,
            maxParcelAreaSqm,
            calculatedZoneArea,
            geometryHash: hash
        }),
        timestamp
    );

    return getZoneRow(zoneId);
}


// ------------------------------------------------------
// GET ZONES
// ------------------------------------------------------

function getZones(actor) {
    if (
        !actor ||
        !["SUPERVISORY_AUTHORITY", "LAND_ADMIN_OFFICER"].includes(actor.role)
    ) {
        fail("Your role is not authorized to view GIS zones.", 403);
    }

    let rows;

    if (actor.role === "LAND_ADMIN_OFFICER") {
        if (!actor.regionId) {
            fail("Officer does not have an assigned region.", 403);
        }

        rows = db.prepare(`
            SELECT *
            FROM zones
            WHERE region_id = ?
            ORDER BY created_at DESC
        `).all(actor.regionId);

    } else if (actor.regionId) {
        rows = db.prepare(`
            SELECT *
            FROM zones
            WHERE region_id = ?
            ORDER BY created_at DESC
        `).all(actor.regionId);

    } else {
        rows = db.prepare(`
            SELECT *
            FROM zones
            ORDER BY created_at DESC
        `).all();
    }

    return rows.map(row => ({
        zoneId: row.zone_id,
        regionId: row.region_id,
        zoneName: row.zone_name,
        allowedLandType: row.allowed_land_type,
        leasePolicy: row.lease_policy,
        status: row.status,
        geojson: JSON.parse(row.geojson),
        actualAreaSqm: turf.area(parseGeoJSON(row.geojson, "Stored zone geometry")),
        maxZoneAreaSqm: Number(row.max_zone_area_sqm || 0),
        minParcelAreaSqm: Number(row.min_parcel_area_sqm || 0),
        maxParcelAreaSqm: Number(row.max_parcel_area_sqm || 0),
        geometryHash: row.geometry_hash,
        geometryVersion: row.geometry_version,
        createdBy: row.created_by,
        updatedBy: row.updated_by,
        createdAt: row.created_at,
        updatedAt: row.updated_at
    }));
}

// ------------------------------------------------------
// UPDATE ZONE
// ------------------------------------------------------

function updateZone(actor, zoneId, payload = {}) {
    requireSupervisor(actor);

    const zone = getZoneRow(zoneId);

    if (!zone) {
        fail("Zone not found.", 404);
    }

    assertZoneRegion(zone, actor);

    const zoneName =
        payload.zoneName === undefined
            ? zone.zoneName
            : String(payload.zoneName).trim();

    const allowedLandType =
        payload.allowedLandType === undefined
            ? zone.allowedLandType
            : String(payload.allowedLandType).trim().toUpperCase();

    if (!zoneName) {
        fail("Zone name cannot be empty.");
    }

    if (!LAND_USE_CATALOGUE[allowedLandType]) {
        fail("Unsupported allowed land type.");
    }

    const leasePolicy = payload.leasePolicy === undefined
        ? zone.leasePolicy
        : String(payload.leasePolicy).trim().toUpperCase();
    if (!["ALLOWED", "BANNED"].includes(leasePolicy)) {
        fail("Lease policy must be ALLOWED or BANNED.");
    }

    const maxZoneAreaSqm = payload.maxZoneAreaSqm === undefined
        ? Number(zone.maxZoneAreaSqm || 0)
        : Number(payload.maxZoneAreaSqm);
    const minParcelAreaSqm = payload.minParcelAreaSqm === undefined
        ? Number(zone.minParcelAreaSqm || 0)
        : Number(payload.minParcelAreaSqm);
    const maxParcelAreaSqm = payload.maxParcelAreaSqm === undefined
        ? Number(zone.maxParcelAreaSqm || 0)
        : Number(payload.maxParcelAreaSqm);
    if (
        !Number.isFinite(maxZoneAreaSqm) ||
        !Number.isFinite(minParcelAreaSqm) ||
        !Number.isFinite(maxParcelAreaSqm) ||
        maxZoneAreaSqm <= 0 ||
        minParcelAreaSqm < 0 ||
        maxParcelAreaSqm <= 0
    ) {
        fail("Zone maximum and parcel limits must be valid; minimum may be zero for legacy zones.");
    }
    if (minParcelAreaSqm > maxParcelAreaSqm) {
        fail("Minimum parcel area cannot exceed maximum parcel area.");
    }
    if (maxParcelAreaSqm > maxZoneAreaSqm) {
        fail("Maximum parcel area cannot exceed maximum zone area.");
    }

    const boundaryChanged = payload.geojson !== undefined;

    const proposedPolygon = boundaryChanged
        ? parseGeoJSON(payload.geojson)
        : parseGeoJSON(zone.geojson);

    
    // -----------------------------------------
    // UPDATED ZONE GEOMETRY VALIDATION
    // -----------------------------------------

    // Edited zone must remain inside its assigned district.
    assertPolygonInsideRegion(proposedPolygon, zone.regionId);

    // Turf returns square metres.
    const updatedZoneAreaSqm = turf.area(proposedPolygon);
    const configuredMaxZoneAreaSqm = maxZoneAreaSqm;

    if (
        !Number.isFinite(updatedZoneAreaSqm) ||
        updatedZoneAreaSqm <= 0
    ) {
        fail("Updated zone boundary has an invalid area.");
    }

    if (minParcelAreaSqm > updatedZoneAreaSqm) {
        fail("Minimum parcel area cannot exceed the actual zone area.");
    }

    // Enforce the proposed maximum for this zone.
    if (updatedZoneAreaSqm > configuredMaxZoneAreaSqm) {
        fail(
            "Updated zone boundary exceeds its configured maximum area.",
            409
        );
    }

    // Preserve the absolute safety ceiling used during zone creation.
    if (updatedZoneAreaSqm > 500_000_000) {
        fail(
            "Updated zone boundary exceeds the 500 km² safety ceiling.",
            409
        );
    }
// Check every existing parcel assigned to this zone.
    // Boundary changes are rejected if any parcel is no
    // longer fully contained in the proposed zone polygon.

    const parcels = db.prepare(`
        SELECT land_id, geojson, status, land_type, land_use_type, parcel_area, area_unit
        FROM lands
        WHERE zone_id = ?
          AND geojson IS NOT NULL
          AND UPPER(status) NOT IN ('INACTIVE', 'REJECTED', 'CANCELLED')
    `).all(zoneId);

    for (const parcel of parcels) {
        const parcelPolygon = getStoredLandGeometry(parcel);

        if (!parcelPolygon) {
            fail(
                `Parcel ${parcel.land_id} has missing or invalid geometry. Resolve it before changing this zone boundary.`,
                409
            );
        }

        if (!turf.booleanWithin(parcelPolygon, proposedPolygon)) {
            fail(
                `Zone boundary cannot be changed because parcel ${parcel.land_id} would fall partly or fully outside it.`,
                409
            );
        }
        const existingParcelAreaSqm = turf.area(parcelPolygon);
        if (existingParcelAreaSqm > maxParcelAreaSqm) {
            fail(
                `Maximum parcel area cannot be reduced below the area of existing parcel ${parcel.land_id}.`,
                409
            );
        }
        if (minParcelAreaSqm > 0 && existingParcelAreaSqm < minParcelAreaSqm) {
            fail(
                `Minimum parcel area cannot be increased above the area of existing parcel ${parcel.land_id}.`,
                409
            );
        }

        if (
            parcel.land_type &&
            parcel.land_type.toUpperCase() !== allowedLandType
        ) {
            fail(
                `Zone classification cannot be changed because parcel ${parcel.land_id} uses ${parcel.land_type}.`,
                409
            );
        }

        const allowedUses = LAND_USE_CATALOGUE[allowedLandType];

        if (
            parcel.land_use_type &&
            !allowedUses.includes(parcel.land_use_type.toUpperCase())
        ) {
            fail(
                `Zone classification cannot be changed because parcel ${parcel.land_id} has an incompatible land use.`,
                409
            );
        }
    }

    const hash = geometryHash(proposedPolygon);
    const timestamp = now();
    const nextVersion = boundaryChanged
        ? zone.geometryVersion + 1
        : zone.geometryVersion;

    const transaction = db.transaction(() => {
        db.prepare(`
            UPDATE zones
            SET
                zone_name = ?,
                allowed_land_type = ?,
                lease_policy = ?,
                max_zone_area_sqm = ?,
                min_parcel_area_sqm = ?,
                max_parcel_area_sqm = ?,
                geojson = ?,
                geometry_hash = ?,
                geometry_version = ?,
                updated_by = ?,
                updated_at = ?
            WHERE zone_id = ?
        `).run(
            zoneName,
            allowedLandType,
            leasePolicy,
            maxZoneAreaSqm,
            minParcelAreaSqm,
            maxParcelAreaSqm,
            JSON.stringify(proposedPolygon.geometry),
            hash,
            nextVersion,
            actor.userId,
            timestamp,
            zoneId
        );

        db.prepare(`
            INSERT INTO audit_events (
                entity_type,
                entity_id,
                action,
                performed_by,
                details,
                created_at
            )
            VALUES (?, ?, ?, ?, ?, ?)
        `).run(
            "GIS_ZONE",
            zoneId,
            boundaryChanged ? "ZONE_BOUNDARY_UPDATED" : "ZONE_UPDATED",
            actor.userId,
            JSON.stringify({
                previousGeometryHash: zone.geometryHash,
                newGeometryHash: hash,
                geometryVersion: nextVersion,
                zoneName,
                allowedLandType,
                leasePolicy,
                maxZoneAreaSqm,
                minParcelAreaSqm,
                maxParcelAreaSqm,
                actualAreaSqm: updatedZoneAreaSqm
            }),
            timestamp
        );
    });

    transaction();

    return getZoneRow(zoneId);
}

// ------------------------------------------------------
// DEACTIVATE ZONE (SAFE SOFT DELETE)
// ------------------------------------------------------
function deactivateZone(actor, zoneId) {
    requireSupervisor(actor);
    const zone = getZoneRow(zoneId);
    if (!zone) fail("Zone not found.", 404);
    assertZoneRegion(zone, actor);
    if (zone.status !== "ACTIVE") fail("Only an active zone can be deactivated.", 409);

    const parcelCount = db.prepare("SELECT COUNT(*) AS count FROM lands WHERE zone_id = ?").get(zoneId).count;
    const leaseCount = db.prepare("SELECT COUNT(*) AS count FROM land_leases WHERE zone_id = ?").get(zoneId).count;
    if (parcelCount > 0 || leaseCount > 0) {
        fail("This zone contains linked parcel or lease records. It cannot be deactivated; preserve its history and manage those records first.", 409);
    }

    const timestamp = now();
    const transaction = db.transaction(() => {
        db.prepare("UPDATE zones SET status = 'INACTIVE', updated_by = ?, updated_at = ? WHERE zone_id = ? AND status = 'ACTIVE'")
            .run(actor.userId, timestamp, zoneId);
        db.prepare(`INSERT INTO audit_events (entity_type, entity_id, action, performed_by, details, created_at)
            VALUES (?, ?, ?, ?, ?, ?)`)
            .run("GIS_ZONE", zoneId, "ZONE_DEACTIVATED", actor.userId,
                JSON.stringify({ zoneName: zone.zoneName, reason: "Supervisor deactivated empty zone; record retained." }), timestamp);
    });
    transaction();
    return getZoneRow(zoneId);
}

// ------------------------------------------------------
// CHANGE ZONE LEASE POLICY
// ------------------------------------------------------

function updateLeasePolicy(actor, zoneId, leasePolicy) {
    requireSupervisor(actor);

    const zone = getZoneRow(zoneId);

    if (!zone) {
        fail("Zone not found.", 404);
    }

    assertZoneRegion(zone, actor);

    const policy = String(leasePolicy || "").trim().toUpperCase();

    if (!["ALLOWED", "BANNED"].includes(policy)) {
        fail("Lease policy must be ALLOWED or BANNED.");
    }

    const timestamp = now();

    const transaction = db.transaction(() => {
        db.prepare(`
            UPDATE zones
            SET
                lease_policy = ?,
                updated_by = ?,
                updated_at = ?
            WHERE zone_id = ?
        `).run(
            policy,
            actor.userId,
            timestamp,
            zoneId
        );

        db.prepare(`
            INSERT INTO audit_events (
                entity_type,
                entity_id,
                action,
                performed_by,
                details,
                created_at
            )
            VALUES (?, ?, ?, ?, ?, ?)
        `).run(
            "GIS_ZONE",
            zoneId,
            policy === "BANNED"
                ? "ZONE_LEASE_BANNED"
                : "ZONE_LEASE_ALLOWED",
            actor.userId,
            JSON.stringify({
                previousPolicy: zone.leasePolicy,
                newPolicy: policy
            }),
            timestamp
        );
    });

    transaction();

    return getZoneRow(zoneId);
}

// ------------------------------------------------------
// VALIDATE PARCEL GEOMETRY
// ------------------------------------------------------


function validateParcel(actor, payload = {}) {
    requireOfficer(actor);

    // -----------------------------------------
    // SELECTED ZONE VALIDATION
    // -----------------------------------------

    const zoneId = payload.zoneId;
    const zone = getZoneRow(zoneId);

    if (!zone) {
        fail("Selected zone was not found.", 404);
    }

    if (zone.status !== "ACTIVE") {
        fail(
            "New parcels cannot be registered in an inactive zone.",
            409
        );
    }

    // Officer must belong to the selected zone's region.
    assertZoneRegion(zone, actor);

    // -----------------------------------------
    // LAND CLASSIFICATION
    // -----------------------------------------

    const classification = validateLandClassification(
        zone.allowedLandType,
        payload.landType,
        payload.landUseType
    );

    // -----------------------------------------
    // PARCEL GEOMETRY
    // -----------------------------------------

    const parcelPolygon = parseGeoJSON(payload.geojson);
    const zonePolygon = parseGeoJSON(
        zone.geojson,
        "Zone boundary"
    );

    // Entire parcel must be inside selected zone.
    if (!turf.booleanWithin(parcelPolygon, zonePolygon)) {
        fail(
            "The entire parcel polygon must be inside the selected zone.",
            409
        );
    }

    // -----------------------------------------
    // PARCEL AREA VALIDATION
    // -----------------------------------------

    const calculatedArea = turf.area(parcelPolygon);

    if (
        !Number.isFinite(calculatedArea) ||
        calculatedArea <= 0
    ) {
        fail("Parcel area is invalid.");
    }

    const minParcelAreaSqm = Number(zone.minParcelAreaSqm || 0);
    const maxParcelAreaSqm = Number(zone.maxParcelAreaSqm || 0);

    if (minParcelAreaSqm > 0 && calculatedArea < minParcelAreaSqm) {
        fail(
            "Parcel is smaller than the minimum parcel area configured for this GIS zone.",
            409
        );
    }

    if (maxParcelAreaSqm > 0 && calculatedArea > maxParcelAreaSqm) {
        fail(
            "Parcel exceeds the maximum parcel area configured for this GIS zone.",
            409
        );
    }

    // Legacy safety limit for zones created before
    // configurable parcel limits were introduced.
    const legacySafetyLimitSqm = 1_011_714.1056;

    if (
        maxParcelAreaSqm <= 0 &&
        calculatedArea > legacySafetyLimitSqm
    ) {
        fail(
            "Parcel exceeds the legacy 250-acre safety limit. Configure a maximum parcel area for this zone.",
            409
        );
    }

    // -----------------------------------------
    // EXISTING PARCEL OVERLAP VALIDATION
    // Boundary touching is allowed.
    // Positive-area overlap is rejected.
    // -----------------------------------------

    const existingParcels = db.prepare(`
        SELECT land_id, geojson
        FROM lands
        WHERE zone_id = ?
          AND geojson IS NOT NULL
          AND UPPER(status) NOT IN (
              'INACTIVE',
              'REJECTED',
              'CANCELLED'
          )
    `).all(zoneId);

    for (const existing of existingParcels) {
        const existingPolygon = getStoredLandGeometry(existing);

        if (!existingPolygon) {
            continue;
        }

        if (
            turf.booleanDisjoint(
                parcelPolygon,
                existingPolygon
            )
        ) {
            continue;
        }

        let intersection;

        try {
            intersection = turf.intersect(
                turf.featureCollection([
                    parcelPolygon,
                    existingPolygon
                ])
            );
        } catch {
            fail(
                `Unable to safely compare parcel geometry with existing parcel ${existing.land_id}.`,
                409
            );
        }

        if (
            intersection &&
            turf.area(intersection) > 0.000001
        ) {
            fail(
                `Parcel overlaps existing registered parcel ${existing.land_id}.`,
                409
            );
        }
    }

    // -----------------------------------------
    // CENTROID
    // -----------------------------------------

    const center = turf.centroid(parcelPolygon);

    const [
        longitude,
        latitude
    ] = center.geometry.coordinates;

    // -----------------------------------------
    // VALIDATED PARCEL RESULT
    // -----------------------------------------

    return {
        zoneId: zone.zoneId,
        regionId: zone.regionId,

        landType: classification.landType,
        landUseType: classification.landUseType,

        geojson: parcelPolygon.geometry,

        calculatedArea,

        areaUnit: "SQ_M",

        latitude,
        longitude,

        geometryHash: geometryHash(parcelPolygon),

        geometryVersion: 1,

        centroid: {
            latitude,
            longitude
        }
    };
}


function parseLeaseWindow(startDate, endDate) {
    if (!startDate || !endDate) fail("Lease start and end dates are required.");
    const parseDate = (value, label, endExclusive = false) => {
        const raw = String(value).trim();
        let date;
        if (/^\d{4}-\d{2}-\d{2}$/.test(raw)) {
            const [year, month, day] = raw.split("-").map(Number);
            const dayOffset = endExclusive ? 1 : 0;
            // The application's calendar dates are interpreted in India Standard Time.
            date = new Date(Date.UTC(year, month - 1, day + dayOffset) - (330 * 60 * 1000));
        } else {
            date = new Date(raw);
        }
        if (!Number.isFinite(date.getTime())) fail(`${label} is invalid.`);
        return Math.floor(date.getTime() / 1000);
    };
    const nowSeconds = Math.floor(Date.now() / 1000);
    const requestedStart = parseDate(startDate, "Lease start date");
    const todayIST = new Intl.DateTimeFormat("en-CA", {
        timeZone: "Asia/Kolkata", year: "numeric", month: "2-digit", day: "2-digit"
    }).format(new Date());
    const isTodayDateOnly = /^\d{4}-\d{2}-\d{2}$/.test(String(startDate)) && String(startDate) === todayIST;
    if (requestedStart < nowSeconds && !isTodayDateOnly) fail("Lease start date cannot be in the past.");
    const startsAt = Math.max(requestedStart, nowSeconds + 10);
    const expiresAt = parseDate(endDate, "Lease end date", true);
    if (expiresAt <= startsAt) fail("Lease end must be after its start.");
    return {
        startsAt,
        expiresAt,
        startISO: new Date(startsAt * 1000).toISOString(),
        endDateISO: /^\d{4}-\d{2}-\d{2}$/.test(String(endDate)) ? String(endDate) : new Date((expiresAt - 86400) * 1000).toISOString().slice(0, 10),
        expiresISO: new Date(expiresAt * 1000).toISOString()
    };
}

function assertLeaseRegion(actor, regionId) {
    if (actor.regionId && actor.regionId !== regionId) {
        fail("This lease is outside your assigned region.", 403);
    }
}

// ------------------------------------------------------
// GET LEASES
// ------------------------------------------------------

function getLeases(actor) {
    if (!actor || !["SUPERVISORY_AUTHORITY", "LAND_ADMIN_OFFICER"].includes(actor.role)) {
        fail("Your role is not authorized to view leases.", 403);
    }
    if (actor.role === "LAND_ADMIN_OFFICER" && !actor.regionId) {
        fail("Officer does not have an assigned region.", 403);
    }
    const regionFilter = actor.regionId || null;
    const rows = regionFilter
        ? db.prepare(`SELECT ll.*, l.survey_number, l.region_id, z.zone_name
            FROM land_leases ll JOIN lands l ON l.land_id = ll.land_id
            JOIN zones z ON z.zone_id = ll.zone_id
            WHERE l.region_id = ? ORDER BY ll.created_at DESC`).all(regionFilter)
        : db.prepare(`SELECT ll.*, l.survey_number, l.region_id, z.zone_name
            FROM land_leases ll JOIN lands l ON l.land_id = ll.land_id
            JOIN zones z ON z.zone_id = ll.zone_id
            ORDER BY ll.created_at DESC`).all();
    const nowMs = Date.now();
    return rows.map(row => {
        const expiredByClock = row.status === "ACTIVE" && Date.parse(row.expires_at || row.end_date) <= nowMs;
        return {
            leaseId: row.lease_id, landId: row.land_id,
            surveyNumber: row.survey_number, zoneId: row.zone_id,
            zoneName: row.zone_name, regionId: row.region_id,
            allocationId: row.allocation_id, lessorId: row.lessor_id,
            lessorType: row.lessor_type || "CITIZEN", lesseeId: row.lessee_id,
            allocatedBy: row.allocated_by, startDate: row.start_date,
            endDate: row.end_date,
            expiresAt: row.expires_at || row.end_date,
            status: expiredByClock ? "EXPIRED_PENDING_FINALIZATION" : row.status,
            renewedFrom: row.renewed_from, renewedTo: row.renewed_to,
            blockchainTxHash: row.blockchain_tx_hash,
            expiryFinalizedAt: row.expiry_finalized_at,
            documentId: row.document_id,
            terminationReason: row.termination_reason,
            terminatedBy: row.terminated_by,
            terminatedAt: row.terminated_at, createdAt: row.created_at
        };
    });
}

// ------------------------------------------------------
// CREATE LEASE (supervisor approval)
// ------------------------------------------------------

async function createLease(actor, payload = {}) {
    requireSupervisor(actor);
    const landId = String(payload.landId || "").trim();
    const zoneId = String(payload.zoneId || "").trim();
    const lesseeId = String(payload.lesseeId || "").trim();
    if (!landId || !zoneId || !lesseeId) fail("Land, zone and lessee are required.");

    const zone = getZoneRow(zoneId);
    if (!zone || zone.status !== "ACTIVE") fail("Active zone not found.", 404);
    assertZoneRegion(zone, actor);
    if (zone.leasePolicy !== "ALLOWED") fail("Leasing is disabled for this zone.", 409);

    const land = db.prepare(`SELECT land_id, region_id, zone_id, status, current_owner_id
        FROM lands WHERE land_id = ?`).get(landId);
    if (!land) fail("Land record not found.", 404);
    assertLeaseRegion(actor, land.region_id);
    if (land.zone_id !== zoneId) fail("Selected land is not assigned to this zone.", 409);
    if (!["AVAILABLE", "ALLOCATED"].includes(String(land.status).toUpperCase())) {
        fail("Only available or allocated land can be leased.", 409);
    }

    const lessee = db.prepare(`SELECT user_id, wallet_address, role, status FROM users WHERE user_id = ?`).get(lesseeId);
    if (!lessee || lessee.role !== "CITIZEN" || lessee.status !== "ACTIVE") {
        fail("Lessee must be an active registered citizen.", 409);
    }

    const window = parseLeaseWindow(payload.startDate, payload.endDate);
    const overlap = db.prepare(`SELECT lease_id FROM land_leases
        WHERE land_id = ? AND status IN ('PENDING', 'ACTIVE')
          AND julianday(COALESCE(expires_at, end_date)) > julianday(?)
          AND julianday(start_date) < julianday(?) LIMIT 1`)
        .get(landId, window.startISO, window.expiresISO);
    if (overlap) fail(`Lease period overlaps existing lease ${overlap.lease_id}.`, 409);

    const owner = land.current_owner_id
        ? db.prepare(`SELECT user_id, wallet_address FROM users WHERE user_id = ?`).get(land.current_owner_id)
        : null;
    if (land.current_owner_id && !owner) fail("Recorded land owner account was not found.", 409);
    if (owner && owner.user_id === lesseeId) fail("The current owner cannot be their own lessee.", 409);

    const leaseId = makeId("LEASE");
    const timestamp = now();
    const lessorId = owner ? owner.user_id : actor.userId; // government represented by approving authority in local audit DB
    const lessorType = owner ? "CITIZEN" : "GOVERNMENT";

    db.prepare(`INSERT INTO land_leases (
        lease_id, land_id, zone_id, allocation_id, lessor_id, lessee_id,
        allocated_by, start_date, end_date, expires_at, status, lessor_type, created_at, updated_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'PENDING', ?, ?, ?)`)
        .run(leaseId, landId, zoneId, payload.allocationId || null, lessorId,
            lesseeId, actor.userId, window.startISO, window.endDateISO, window.expiresISO,
            lessorType, timestamp, timestamp);

    try {
        const chain = await createLeaseOnBlockchain(actor.walletAddress, {
            leaseId, landId,
            lessorWallet: owner ? owner.wallet_address : "0x0000000000000000000000000000000000000000",
            lesseeWallet: lessee.wallet_address,
            startsAt: window.startsAt, expiresAt: window.expiresAt
        });
        db.prepare(`UPDATE land_leases SET status = 'ACTIVE', blockchain_tx_hash = ?, updated_at = ? WHERE lease_id = ?`)
            .run(chain.transactionHash, now(), leaseId);
        db.prepare(`INSERT INTO audit_events (entity_type, entity_id, action, performed_by, details, created_at)
            VALUES (?, ?, ?, ?, ?, ?)`)
            .run("LAND_LEASE", leaseId, "LEASE_CREATED", actor.userId,
                JSON.stringify({ landId, zoneId, lesseeId, lessorType, startsAt: window.startISO, expiresAt: window.expiresISO, transactionHash: chain.transactionHash }), now());
    } catch (error) {
        db.prepare(`UPDATE land_leases SET status = 'FAILED', updated_at = ? WHERE lease_id = ?`).run(now(), leaseId);
        throw error;
    }
    return db.prepare(`SELECT lease_id AS leaseId, land_id AS landId, zone_id AS zoneId,
        lessor_id AS lessorId, lessor_type AS lessorType, lessee_id AS lesseeId,
        start_date AS startDate, end_date AS endDate, status, blockchain_tx_hash AS blockchainTxHash
        FROM land_leases WHERE lease_id = ?`).get(leaseId);
}

// ------------------------------------------------------
// RENEW LEASE â€” creates a new linked record
// ------------------------------------------------------

async function renewLease(actor, leaseId, payload = {}) {
    requireSupervisor(actor);
    const previous = db.prepare(`SELECT ll.*, l.region_id FROM land_leases ll
        JOIN lands l ON l.land_id = ll.land_id WHERE ll.lease_id = ?`).get(leaseId);
    if (!previous) fail("Lease record not found.", 404);
    assertLeaseRegion(actor, previous.region_id);
    if (previous.status !== "ACTIVE") fail("Only an active lease can be renewed.", 409);
    if (Date.parse(previous.expires_at || previous.end_date) <= Date.now()) fail("An expired lease cannot be renewed.", 409);
    if (previous.renewed_to) fail("This lease already has a renewal record.", 409);

    const window = parseLeaseWindow(payload.startDate || previous.expires_at || previous.end_date, payload.endDate);
    if (window.startsAt < Math.floor(Date.parse(previous.expires_at || previous.end_date) / 1000)) {
        fail("Renewal must start at or after the previous lease expiry.", 409);
    }
    const lessee = db.prepare(`SELECT wallet_address, status FROM users WHERE user_id = ? AND role = 'CITIZEN'`).get(previous.lessee_id);
    if (!lessee || lessee.status !== "ACTIVE") fail("The lessee must still be an active citizen.", 409);

    const newLeaseId = makeId("LEASE");
    const timestamp = now();
    db.prepare(`INSERT INTO land_leases (
        lease_id, land_id, zone_id, allocation_id, lessor_id, lessee_id,
        allocated_by, start_date, end_date, expires_at, status, document_id, lessor_type,
        renewed_from, created_at, updated_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'PENDING', ?, ?, ?, ?, ?)`)
        .run(newLeaseId, previous.land_id, previous.zone_id, previous.allocation_id,
            previous.lessor_id, previous.lessee_id, actor.userId,
            window.startISO, window.endDateISO, window.expiresISO, previous.document_id,
            previous.lessor_type || "CITIZEN", leaseId, timestamp, timestamp);
    try {
        const chain = await renewLeaseOnBlockchain(actor.walletAddress, {
            leaseId: newLeaseId, previousLeaseId: leaseId,
            startsAt: window.startsAt, expiresAt: window.expiresAt
        });
        db.prepare(`UPDATE land_leases SET status = 'ACTIVE', blockchain_tx_hash = ?, updated_at = ? WHERE lease_id = ?`)
            .run(chain.transactionHash, now(), newLeaseId);
        db.prepare(`UPDATE land_leases SET renewed_to = ?, updated_at = ? WHERE lease_id = ?`)
            .run(newLeaseId, now(), leaseId);
        db.prepare(`INSERT INTO audit_events (entity_type, entity_id, action, performed_by, details, created_at)
            VALUES (?, ?, ?, ?, ?, ?)`)
            .run("LAND_LEASE", newLeaseId, "LEASE_RENEWED", actor.userId,
                JSON.stringify({ renewedFrom: leaseId, transactionHash: chain.transactionHash }), now());
    } catch (error) {
        db.prepare(`UPDATE land_leases SET status = 'FAILED', updated_at = ? WHERE lease_id = ?`).run(now(), newLeaseId);
        throw error;
    }
    return { leaseId: newLeaseId, renewedFrom: leaseId, startDate: window.startISO, endDate: window.endDateISO, expiresAt: window.expiresISO, status: "ACTIVE" };
}

// ------------------------------------------------------
// TERMINATE LEASE
// ------------------------------------------------------

async function terminateLease(actor, leaseId, reason) {
    requireSupervisor(actor);

    const cleanReason = String(reason || "").trim();

    if (!cleanReason) {
        fail("A termination reason is required.");
    }

    const lease = db.prepare(`
        SELECT
            ll.*,
            l.region_id
        FROM land_leases ll
        JOIN lands l ON l.land_id = ll.land_id
        WHERE ll.lease_id = ?
    `).get(leaseId);

    if (!lease) {
        fail("Lease record not found.", 404);
    }

    if (
        actor.regionId &&
        actor.regionId !== lease.region_id
    ) {
        fail("This lease is outside the supervisor's assigned region.", 403);
    }

    if (lease.status !== "ACTIVE") {
        fail(`Only an ACTIVE lease can be terminated. Current status: ${lease.status}.`, 409);
    }

    const chainResult = await terminateLeaseOnBlockchain(
        actor.walletAddress,
        leaseId,
        cleanReason
    );
    const timestamp = now();

    const transaction = db.transaction(() => {
        const result = db.prepare(`
            UPDATE land_leases
            SET
                status = 'TERMINATED_BY_SUPERVISOR',
                termination_reason = ?,
                terminated_by = ?,
                terminated_at = ?,
                blockchain_tx_hash = ?,
                updated_at = ?
            WHERE lease_id = ?
              AND status = 'ACTIVE'
        `).run(
            cleanReason,
            actor.userId,
            timestamp,
            chainResult.transactionHash,
            timestamp,
            leaseId
        );

        if (result.changes !== 1) {
            fail("Lease status changed before termination could be completed.", 409);
        }

        db.prepare(`
            INSERT INTO audit_events (
                entity_type,
                entity_id,
                action,
                performed_by,
                details,
                created_at
            )
            VALUES (?, ?, ?, ?, ?, ?)
        `).run(
            "LAND_LEASE",
            leaseId,
            "LEASE_TERMINATED_BY_SUPERVISOR",
            actor.userId,
            JSON.stringify({
                landId: lease.land_id,
                zoneId: lease.zone_id,
                reason: cleanReason,
                previousStatus: lease.status,
                newStatus: "TERMINATED_BY_SUPERVISOR",
                transactionHash: chainResult.transactionHash
            }),
            timestamp
        );
    });

    transaction();

    return db.prepare(`
        SELECT
            lease_id AS leaseId,
            land_id AS landId,
            zone_id AS zoneId,
            lessor_id AS lessorId,
            lessee_id AS lesseeId,
            allocated_by AS allocatedBy,
            start_date AS startDate,
            end_date AS endDate,
            status,
            termination_reason AS terminationReason,
            terminated_by AS terminatedBy,
            terminated_at AS terminatedAt,
            updated_at AS updatedAt
        FROM land_leases
        WHERE lease_id = ?
    `).get(leaseId);
}

async function finalizeLeaseExpiry(actor, leaseId) {
    if (!actor || !["SUPERVISORY_AUTHORITY", "LAND_ADMIN_OFFICER"].includes(actor.role)) {
        fail("Your role is not authorized to finalize lease expiry.", 403);
    }
    const lease = db.prepare(`SELECT ll.*, l.region_id FROM land_leases ll
        JOIN lands l ON l.land_id = ll.land_id WHERE ll.lease_id = ?`).get(leaseId);
    if (!lease) fail("Lease record not found.", 404);
    if (actor.role === "LAND_ADMIN_OFFICER" && actor.regionId !== lease.region_id) {
        fail("This lease is outside the officer's assigned region.", 403);
    }
    if (actor.role === "SUPERVISORY_AUTHORITY" && actor.regionId && actor.regionId !== lease.region_id) {
        fail("This lease is outside the supervisor's assigned region.", 403);
    }
    if (lease.status === "EXPIRED") return { leaseId, status: "EXPIRED", alreadyFinalized: true };
    if (lease.status !== "ACTIVE") fail("Only an active lease can be finalized as expired.", 409);
    if (Date.parse(lease.expires_at || lease.end_date) > Date.now()) fail("Lease expiry time has not been reached.", 409);
    const chain = await finalizeLeaseExpiryOnBlockchain(actor.walletAddress, leaseId);
    const timestamp = now();
    db.prepare(`UPDATE land_leases SET status = 'EXPIRED', expiry_finalized_at = ?, blockchain_tx_hash = ?, updated_at = ? WHERE lease_id = ? AND status = 'ACTIVE'`)
        .run(timestamp, chain.transactionHash, timestamp, leaseId);
    db.prepare(`INSERT INTO audit_events (entity_type, entity_id, action, performed_by, details, created_at)
        VALUES (?, ?, ?, ?, ?, ?)`)
        .run("LAND_LEASE", leaseId, "LEASE_EXPIRY_FINALIZED", actor.userId,
            JSON.stringify({ transactionHash: chain.transactionHash }), timestamp);
    return { leaseId, status: "EXPIRED", expiryFinalizedAt: timestamp, transactionHash: chain.transactionHash };
}


// ------------------------------------------------------
// GIS MAP DATA â€” zones and registered parcel boundaries
// ------------------------------------------------------

function getMapData(actor, requestedRegionId = null) {
    if (!actor || !["SUPERVISORY_AUTHORITY", "LAND_ADMIN_OFFICER"].includes(actor.role)) {
        fail("Your role is not authorized to view GIS map data.", 403);
    }

    let regionId = requestedRegionId ? String(requestedRegionId) : null;

    // Land Admin Officers remain restricted to their assigned district.
    if (actor.role === "LAND_ADMIN_OFFICER") {
        if (!actor.regionId) {
            fail("Officer does not have an assigned region.", 403);
        }

        if (regionId && regionId !== actor.regionId) {
            fail("You cannot view another district.", 403);
        }

        regionId = actor.regionId;
    }

    // Supervisory Authority:
    // null regionId = all districts.
    // Explicit regionId = selected district only.


    // The map is an operational view: only ACTIVE zones are shown.
    // Parcel visibility is tied to an ACTIVE parent zone so that a parcel
    // in an inactive zone (for example, palli) cannot remain on the map.
    const zoneRows = regionId
        ? db.prepare(`
            SELECT * FROM zones
            WHERE region_id = ? AND UPPER(COALESCE(status, '')) = 'ACTIVE'
            ORDER BY created_at
        `).all(regionId)
        : db.prepare(`
            SELECT * FROM zones
            WHERE UPPER(COALESCE(status, '')) = 'ACTIVE'
            ORDER BY created_at
        `).all();

    const parcelRows = regionId
        ? db.prepare(`
            SELECT l.land_id, l.survey_number, l.zone_id, l.region_id, l.status,
                   l.geojson, l.latitude, l.longitude, l.parcel_area, l.area_unit,
                   l.land_type, l.land_use_type
            FROM lands l
            INNER JOIN zones z ON z.zone_id = l.zone_id
            WHERE l.region_id = ?
              AND UPPER(COALESCE(z.status, '')) = 'ACTIVE'
              AND UPPER(COALESCE(l.status, '')) NOT IN ('INACTIVE', 'REJECTED', 'CANCELLED')
            ORDER BY l.created_at
        `).all(regionId)
        : db.prepare(`
            SELECT l.land_id, l.survey_number, l.zone_id, l.region_id, l.status,
                   l.geojson, l.latitude, l.longitude, l.parcel_area, l.area_unit,
                   l.land_type, l.land_use_type
            FROM lands l
            INNER JOIN zones z ON z.zone_id = l.zone_id
            WHERE UPPER(COALESCE(z.status, '')) = 'ACTIVE'
              AND UPPER(COALESCE(l.status, '')) NOT IN ('INACTIVE', 'REJECTED', 'CANCELLED')
            ORDER BY l.created_at
        `).all();

    const zones = zoneRows.flatMap(row => {
        try {
            const parsed = typeof row.geojson === "string" ? JSON.parse(row.geojson) : row.geojson;
            if (!parsed) return [];
            return [{
                zoneId: row.zone_id,
                regionId: row.region_id,
                zoneName: row.zone_name,
                allowedLandType: row.allowed_land_type,
                leasePolicy: row.lease_policy,
                status: row.status,
                geojson: parsed
            }];
        } catch {
            return [];
        }
    });

    const parcels = [];
    const unmappedParcels = [];
    for (const row of parcelRows) {
        const properties = {
            landId: row.land_id,
            surveyNumber: row.survey_number,
            zoneId: row.zone_id,
            regionId: row.region_id,
            status: row.status,
            parcelArea: row.parcel_area,
            areaUnit: row.area_unit,
            landType: row.land_type,
            landUseType: row.land_use_type
        };

        try {
            let parsed = row.geojson
                ? (typeof row.geojson === "string" ? JSON.parse(row.geojson) : row.geojson)
                : null;

            // Legacy parcels without a polygon can still be located using
            // their stored centroid. They appear as point markers, not polygons.
            if (!parsed && Number.isFinite(Number(row.latitude)) &&
                Number.isFinite(Number(row.longitude)) &&
                Number(row.latitude) >= -90 && Number(row.latitude) <= 90 &&
                Number(row.longitude) >= -180 && Number(row.longitude) <= 180) {
                parsed = {
                    type: "Feature",
                    properties: {},
                    geometry: {
                        type: "Point",
                        coordinates: [Number(row.longitude), Number(row.latitude)]
                    }
                };
            }

            if (parsed && parsed.type !== "Feature") {
                parsed = { type: "Feature", properties: {}, geometry: parsed };
            }
            if (!parsed || !parsed.geometry) {
                unmappedParcels.push(properties);
                continue;
            }

            parsed.properties = { ...(parsed.properties || {}), ...properties };
            parcels.push(parsed);
        } catch {
            unmappedParcels.push(properties);
        }
    }

    return {
        zones,
        parcels,
        unmappedParcels,
        regionId,
        counts: {
            activeZones: zones.length,
            visibleParcels: parcels.length,
            parcelsWithoutGeometry: unmappedParcels.length
        }
    };
}

function getMyLeases(actor) {
    if (!actor || actor.role !== "CITIZEN") {
        fail("Only a citizen can view their leased parcels.", 403);
    }
    const rows = db.prepare(`
        SELECT ll.lease_id, ll.land_id, ll.zone_id, ll.lessee_id,
               ll.start_date, ll.end_date, ll.expires_at, ll.status AS lease_status,
               l.survey_number, l.parcel_area, l.area_unit, l.location, l.latitude,
               l.longitude, l.land_type, l.land_use_type, l.region_id, l.zone,
               l.status AS land_status, l.current_owner_id, l.ownership_status,
               z.zone_name
        FROM land_leases ll
        JOIN lands l ON l.land_id = ll.land_id
        LEFT JOIN zones z ON z.zone_id = ll.zone_id
        WHERE ll.lessee_id = ?
        ORDER BY ll.created_at DESC
    `).all(actor.userId);
    const nowMs = Date.now();
    return rows.filter(row => {
        const expiry = Date.parse(row.expires_at || row.end_date);
        return row.lease_status === "ACTIVE" && Number.isFinite(expiry) && expiry > nowMs;
    }).map(row => ({
        landId: row.land_id,
        surveyNumber: row.survey_number,
        parcelArea: row.parcel_area,
        areaUnit: row.area_unit,
        location: row.location,
        latitude: row.latitude,
        longitude: row.longitude,
        landType: row.land_type,
        landUseType: row.land_use_type,
        regionId: row.region_id,
        zone: row.zone_name || row.zone,
        status: row.land_status,
        currentOwnerId: row.current_owner_id,
        ownershipStatus: row.ownership_status,
        accessType: "LEASED",
        leaseId: row.lease_id,
        leaseStatus: "ACTIVE",
        leaseStartDate: row.start_date,
        leaseEndDate: row.end_date,
        leaseExpiresAt: row.expires_at || row.end_date,
        lesseeId: row.lessee_id
    }));
}

module.exports = {
    createZone,
    getZones,
    getMapData,
    getMyLeases,
    updateZone,
    deactivateZone,
    updateLeasePolicy,
    validateParcel,
    getLeases,
    createLease,
    renewLease,
    terminateLease,
    finalizeLeaseExpiry
};

