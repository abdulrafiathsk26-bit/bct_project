const landService =
    require("../services/land.service");
const gisService =
    require("../services/gis.service");


// =========================================================
// CREATE LAND
// =========================================================

async function createLand(req, res) {

    try {

        const actor = req.actor;
        if (!actor || actor.role !== "LAND_ADMIN_OFFICER") {
            const error = new Error("Only an authenticated Land Administration Officer can register a parcel.");
            error.statusCode = 403;
            throw error;
        }

        // Validate geometry server-side; never trust browser-calculated area,
        // centroid, region, or zone ownership.
        const spatial = gisService.validateParcel(actor, {
            zoneId: req.body.zoneId,
            geojson: req.body.geojson,
            landType: req.body.landType,
            landUseType: req.body.landUseType
        });

        const zoneRows = gisService.getZones(actor);
        const selectedZone = zoneRows.find(zone => zone.zoneId === spatial.zoneId);
        if (!selectedZone) {
            const error = new Error("Selected GIS zone is not available to this officer.");
            error.statusCode = 403;
            throw error;
        }

        const result = await landService.createLand({
            ...req.body,
            parcelArea: Math.max(1, Math.round(spatial.calculatedArea)),
            areaUnit: "SQ_M",
            location: req.body.location || `${selectedZone.zoneName}, ${spatial.regionId}`,
            latitude: spatial.latitude,
            longitude: spatial.longitude,
            regionId: spatial.regionId,
            zone: selectedZone.zoneName,
            zoneId: spatial.zoneId,
            geojson: JSON.stringify(spatial.geojson),
            geometryHash: spatial.geometryHash,
            geometryVersion: spatial.geometryVersion,
            geometryReference: spatial.geometryHash,
            createdBy: actor.userId
        });

        res.status(201).json({

            status: "success",

            message:
                "Land registered successfully on blockchain and SQLite.",

            data: result

        });

    } catch (error) {

        console.error(
            "Create land error:",
            error.message
        );

        res.status(
            error.statusCode || 500
        ).json({

            status: "error",

            message:
                error.message

        });

    }
}


// =========================================================
// GET LAND
// =========================================================

function getLandById(req, res) {

    try {

        const land =
            landService.getLandById(
                req.params.landId
            );


        if (!land) {

            return res.status(404).json({

                status: "error",

                message:
                    "Land record not found."

            });

        }


        res.json({

            status: "success",

            data: land

        });

    } catch (error) {

        console.error(
            "Get land error:",
            error.message
        );

        res.status(500).json({

            status: "error",

            message:
                error.message

        });

    }
}


// =========================================================
// GET ALL LANDS
// =========================================================

function getAllLands(req, res) {

    try {

        const lands =
            landService.getAllLands();


        res.json({

            status: "success",

            count:
                lands.length,

            data:
                lands

        });

    } catch (error) {

        console.error(
            "Get all lands error:",
            error.message
        );

        res.status(500).json({

            status: "error",

            message:
                error.message

        });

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