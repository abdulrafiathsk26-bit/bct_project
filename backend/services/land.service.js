const db =
    require("../../database/database");

const {
    registerLand:
        registerLandOnBlockchain,

    getBlockchainLand
} =
    require("./blockchain.service");

const {
    getIdentityByUserId
} =
    require("./identity.service");

const gisService = require("./gis.service");


// =========================================================
// ERROR HELPER
// =========================================================

function fail(
    message,
    statusCode = 400
) {

    const error =
        new Error(message);

    error.statusCode =
        statusCode;

    throw error;

}


// =========================================================
// GENERATE LAND ID
// =========================================================

function generateLandId() {
    const year = new Date().getFullYear();
    const prefix = `LR-${year}-`;

    const result = db.prepare(`
        SELECT MAX(
            CAST(SUBSTR(land_id, ?) AS INTEGER)
        ) AS maxNumber
        FROM lands
        WHERE land_id LIKE ?
    `).get(
        prefix.length + 1,
        `${prefix}%`
    );

    const nextNumber = Number(result?.maxNumber || 0) + 1;

    return `${prefix}${String(nextNumber).padStart(4, "0")}`;
}

// =========================================================
// GET LAND BY ID
// =========================================================

function getLandById(
    landId
) {

    if (!landId) {

        fail(
            "Land ID is required."
        );

    }


    return db.prepare(`
        SELECT

            land_id AS landId,

            survey_number AS surveyNumber,

            parcel_identifier AS parcelIdentifier,

            parcel_area AS parcelArea,

            area_unit AS areaUnit,

            location,

            latitude,

            longitude,

            geometry_reference AS geometryReference,

            land_type AS landType,

            land_use_type AS landUseType,

            zone,
            zone_id AS zoneId,

            region_id AS regionId,

            origin,

            status,

            current_owner_id AS currentOwnerId,

            owner_type AS ownerType,

            ownership_status AS ownershipStatus,

            created_by AS createdBy,

            administrative_order_id AS administrativeOrderId,

            allocated_at AS allocatedAt,

            created_at AS createdAt,

            updated_at AS updatedAt

        FROM lands

        WHERE land_id = ?

    `).get(
        landId
    );

}


// =========================================================
// GET ALL LANDS
// =========================================================

function getAllLands() {

    return db.prepare(`
        SELECT

            land_id AS landId,

            survey_number AS surveyNumber,

            parcel_identifier AS parcelIdentifier,

            parcel_area AS parcelArea,

            area_unit AS areaUnit,

            location,

            latitude,

            longitude,

            geometry_reference AS geometryReference,

            land_type AS landType,

            land_use_type AS landUseType,

            zone,
            zone_id AS zoneId,

            region_id AS regionId,

            origin,

            status,

            current_owner_id AS currentOwnerId,

            owner_type AS ownerType,

            ownership_status AS ownershipStatus,

            created_by AS createdBy,

            administrative_order_id AS administrativeOrderId,

            allocated_at AS allocatedAt,

            created_at AS createdAt,

            updated_at AS updatedAt

        FROM lands

        ORDER BY created_at DESC

    `).all();

}


// =========================================================
// CREATE LAND
// =========================================================

async function createLand(payload = {}) {
    const {
        surveyNumber,
        parcelIdentifier = null,
        parcelArea,
        areaUnit,
        location,
        latitude = null,
        longitude = null,
        geometryReference = null,
        landType,
        landUseType,
        zone = null,
        zoneId = null,
        geojson = null,
        geometryHash = null,
        geometryVersion = 1,
        regionId,
        origin = "REGISTRY",
        createdBy,
        administrativeOrderId = null
    } = payload;

    const clean = (value) =>
        typeof value === "string" ? value.trim() : value;

    const cleanSurvey = clean(surveyNumber);
    const cleanParcel = clean(parcelIdentifier);
    const cleanUnit = clean(areaUnit);
    const cleanLocation = clean(location);
    const cleanLandType = clean(landType);
    const cleanLandUse = clean(landUseType);
    const cleanZone = clean(zone);
    const cleanZoneId = clean(zoneId);
    const cleanGeoJSON = clean(geojson);
    const cleanRegion = clean(regionId);

    if ((cleanZoneId && !cleanGeoJSON) || (!cleanZoneId && cleanGeoJSON)) {
        fail("A GIS zone and parcel boundary must be supplied together.");
    }
    const cleanCreator = clean(createdBy);

    if (!cleanSurvey) fail("Survey number is required.");
    if (!cleanUnit) fail("Area unit is required.");
    if (!cleanLocation) fail("Location is required.");
    if (!cleanLandType) fail("Land type is required.");
    if (!cleanLandUse) fail("Land use type is required.");
    if (!cleanRegion) fail("Region ID is required.");
    if (!cleanCreator) fail("Created-by user ID is required.");

    if (
        parcelArea === undefined ||
        parcelArea === null ||
        String(parcelArea).trim() === ""
    ) {
        fail("Parcel area is required.");
    }

   const numericArea = Number(parcelArea);

if (!Number.isSafeInteger(numericArea) || numericArea <= 0) {
    fail("Parcel area must be a positive whole number.");
}

    const validUnits = [
        "SQ_FT",
        "SQ_M",
        "ACRE",
        "HECTARE",
        "CENT"
    ];

    if (!validUnits.includes(cleanUnit)) {
        fail(`Unsupported area unit: ${cleanUnit}`);
    }

    const parseCoordinate = (value, field, min, max) => {
        if (value === null || value === undefined || value === "") {
            return null;
        }

        const number = Number(value);

        if (!Number.isFinite(number) || number < min || number > max) {
            fail(`${field} must be a valid number between ${min} and ${max}.`);
        }

        return number;
    };

    const numericLatitude =
        parseCoordinate(latitude, "Latitude", -90, 90);

    const numericLongitude =
        parseCoordinate(longitude, "Longitude", -180, 180);

    if (
        (numericLatitude === null) !==
        (numericLongitude === null)
    ) {
        fail("Latitude and longitude must either both be provided or both be empty.");
    }

    const officer = getIdentityByUserId(cleanCreator);

    if (!officer) {
        fail("Creating officer not found.", 404);
    }

    if (officer.role !== "LAND_ADMIN_OFFICER") {
        fail("Only a Land Administration Officer can register land.", 403);
    }

    if (officer.status !== "ACTIVE") {
        fail("Officer account is not active.", 403);
    }

    if (!officer.walletAddress) {
        fail("Officer wallet address is missing.", 409);
    }

    if (officer.regionId !== cleanRegion) {
        fail("Officer is not authorized for this region.", 403);
    }

    if (db.prepare(`
        SELECT 1 FROM regions WHERE region_id = ?
    `).get(cleanRegion) === undefined) {
        fail("Specified region does not exist.", 404);
    }


// --------------------------------------------------
// SERVER-SIDE GIS PARCEL VALIDATION
// Must complete before blockchain registration.
// --------------------------------------------------

let validatedParcel = null;

if (cleanZoneId) {
    validatedParcel = gisService.validateParcel(officer, {
        zoneId: cleanZoneId,
        geojson: cleanGeoJSON,
        landType: cleanLandType,
        landUseType: cleanLandUse
    });

    const areaToSqm = {
        SQ_M: 1,
        SQ_FT: 0.09290304,
        CENT: 40.468564224,
        ACRE: 4046.8564224,
        HECTARE: 10000
    };

    const conversionFactor = areaToSqm[cleanUnit];

    if (!conversionFactor) {
        fail("Unsupported area unit for GIS registration.");
    }

    const declaredAreaSqm = numericArea * conversionFactor;
    const calculatedAreaSqm = validatedParcel.calculatedArea;

    // Allow up to 5% difference for manual entry and rounding.
    const allowedDifference = Math.max(
        calculatedAreaSqm * 0.05,
        1
    );

    if (
        !Number.isFinite(declaredAreaSqm) ||
        !Number.isFinite(calculatedAreaSqm) ||
        Math.abs(declaredAreaSqm - calculatedAreaSqm) >
            allowedDifference
    ) {
        fail(
            "Entered parcel area differs from the GIS-calculated area by more than 5%.",
            409
        );
    }
}

const finalGeoJSON = validatedParcel
    ? JSON.stringify(validatedParcel.geojson)
    : null;

const finalGeometryHash = validatedParcel
    ? validatedParcel.geometryHash
    : null;

const finalGeometryVersion = validatedParcel
    ? validatedParcel.geometryVersion
    : null;

const finalLatitude = validatedParcel
    ? validatedParcel.latitude
    : numericLatitude;

const finalLongitude = validatedParcel
    ? validatedParcel.longitude
    : numericLongitude;
    if (db.prepare(`
        SELECT 1 FROM lands WHERE survey_number = ?
    `).get(cleanSurvey)) {
        fail("Survey number already exists.", 409);
    }

    if (cleanParcel && db.prepare(`
        SELECT 1 FROM lands WHERE parcel_identifier = ?
    `).get(cleanParcel)) {
        fail("Parcel identifier already exists.", 409);
    }

    const landId = generateLandId();
    const createdAt = new Date().toISOString();

    // Register on chain first. If the database transaction fails,
    // report the chain transaction so the mismatch can be recovered.
    const blockchainResult = await registerLandOnBlockchain(
        officer.walletAddress,
        landId,
        cleanSurvey,
        String(numericArea),
        cleanUnit,
        cleanLocation,
        cleanLandUse,
        cleanZone || "",
        cleanRegion
    );
    const blockchainLand = await getBlockchainLand(landId);

if (
    !blockchainLand ||
    blockchainLand[10] !== true ||
    String(blockchainLand[0]) !== landId ||
    String(blockchainLand[1]) !== cleanSurvey ||
    BigInt(blockchainLand[2]) !== BigInt(numericArea) ||
    String(blockchainLand[3]) !== cleanUnit ||
    String(blockchainLand[4]) !== cleanLocation ||
    String(blockchainLand[5]) !== cleanLandUse ||
    String(blockchainLand[6]) !== String(cleanZone || "") ||
    String(blockchainLand[7]) !== cleanRegion ||
    Number(blockchainLand[9]) !== 1
) {
    fail(
        "Registered land could not be verified against the blockchain record. SQLite was not updated.",
        409
    );
}

    try {
        const transaction = db.transaction(() => {
            db.prepare(`
                INSERT INTO lands (
                    land_id, survey_number, parcel_identifier,
                    parcel_area, area_unit, location,
                    latitude, longitude, geometry_reference,
                    land_type, land_use_type, zone,
                    region_id, origin, status,
                    current_owner_id, owner_type, ownership_status,
                    created_by, administrative_order_id,
                    allocated_at, created_at, updated_at,
                    zone_id, geojson, geometry_hash, geometry_version
                ) VALUES (
                    ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?,
                    ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?,
                    ?, ?, ?, ?
                )
            `).run(
                landId,
                cleanSurvey,
                cleanParcel || null,
                numericArea,
                cleanUnit,
                cleanLocation,
                finalLatitude,
                finalLongitude,
                clean(geometryReference) || null,
                cleanLandType,
                cleanLandUse,
                cleanZone || null,
                cleanRegion,
                clean(origin) || "REGISTRY",
                "AVAILABLE",
                null,
                "GOVERNMENT",
                "GOVERNMENT_OWNED",
                cleanCreator,
                administrativeOrderId,
                null,
                createdAt,
                createdAt,
                cleanZoneId || null,
                finalGeoJSON,
                finalGeometryHash,
                finalGeometryVersion
            );

            db.prepare(`
                INSERT INTO land_events (
                    land_id, request_id, event_type,
                    previous_owner_id, new_owner_id,
                    previous_area, new_area,
                    previous_land_use, new_land_use,
                    previous_land_type, new_land_type,
                    reason, performed_by, document_id,
                    blockchain_reference, description, created_at
                ) VALUES (
                    ?, NULL, ?, NULL, NULL, NULL, ?,
                    NULL, ?, NULL, ?, ?, ?, NULL, ?, ?, ?
                )
            `).run(
                landId,
                "LAND_REGISTERED",
                numericArea,
                cleanLandUse,
                cleanLandType,
                "Land registered in the land registry.",
                cleanCreator,
                blockchainResult.transactionHash,
                `Land ${landId} registered by authorized officer.`,
                createdAt
            );
        });

        transaction();
    } catch (databaseError) {
        const error = new Error(
            `Blockchain registration succeeded (${blockchainResult.transactionHash}), but database registration failed. Do not retry with a new land ID. Database error: ${databaseError.message}`
        );
        error.statusCode = 500;
        error.blockchainTransactionHash = blockchainResult.transactionHash;
        error.landId = landId;
        throw error;
    }

    createAuditSafely({
        entityType: "LAND",
        entityId: landId,
        action: "LAND_REGISTERED",
        performedBy: cleanCreator,
        details: {
            surveyNumber: cleanSurvey,
            regionId: cleanRegion,
            blockchainTransaction: blockchainResult.transactionHash
        }
    });

    return {
        land: getLandById(landId),
        blockchain: {
            transactionHash: blockchainResult.transactionHash
        }
    };
}

// =========================================================
// AUDIT HELPER
// =========================================================

function createAuditSafely(
    payload
) {

    try {

        const auditService =
            require("./audit.service");

        auditService.createAuditEvent(
            payload
        );

    } catch (error) {

        console.warn(
            "Audit event could not be created:",
            error.message
        );

    }

}


// =========================================================
// EXPORTS
// =========================================================

module.exports = {

    createLand,

    getLandById,

    getAllLands

};