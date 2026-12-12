
const gisService = require("../services/gis.service");
const gisReferenceService = require("../services/gis-reference.service");

function sendError(res, error) {
    console.error("GIS API error:", error.message);

    return res.status(error.statusCode || 500).json({
        status: "error",
        message: error.message || "GIS operation failed."
    });
}

// POST /api/gis/zones
function createZone(req, res) {
    try {
        const data = gisService.createZone(
            req.actor,
            req.body
        );

        return res.status(201).json({
            status: "success",
            message: "GIS zone created successfully.",
            data
        });
    } catch (error) {
        return sendError(res, error);
    }
}

// GET /api/gis/zones
function getZones(req, res) {
    try {
        const data = gisService.getZones(req.actor);

        return res.json({
            status: "success",
            count: data.length,
            data
        });
    } catch (error) {
        return sendError(res, error);
    }
}

// PATCH /api/gis/zones/:zoneId
function updateZone(req, res) {
    try {
        const data = gisService.updateZone(
            req.actor,
            req.params.zoneId,
            req.body
        );

        return res.json({
            status: "success",
            message: "GIS zone updated successfully.",
            data
        });
    } catch (error) {
        return sendError(res, error);
    }
}

// DELETE /api/gis/zones/:zoneId — safely deactivate an empty zone
function deactivateZone(req, res) {
    try {
        const data = gisService.deactivateZone(req.actor, req.params.zoneId);
        return res.json({ status: "success", message: "GIS zone deactivated. Its record and audit history were retained.", data });
    } catch (error) {
        return sendError(res, error);
    }
}

// PATCH /api/gis/zones/:zoneId/lease-policy
function updateLeasePolicy(req, res) {
    try {
        const data = gisService.updateLeasePolicy(
            req.actor,
            req.params.zoneId,
            req.body.leasePolicy
        );

        return res.json({
            status: "success",
            message: "Zone lease policy updated successfully.",
            data
        });
    } catch (error) {
        return sendError(res, error);
    }
}

// POST /api/gis/parcels/validate
function validateParcel(req, res) {
    try {
        const data = gisService.validateParcel(
            req.actor,
            req.body
        );

        return res.json({
            status: "success",
            message: "Parcel geometry validated successfully.",
            data
        });
    } catch (error) {
        return sendError(res, error);
    }
}

// GET /api/gis/leases
function getLeases(req, res) {
    try {
        const data = gisService.getLeases(req.actor);

        return res.json({
            status: "success",
            count: data.length,
            data
        });
    } catch (error) {
        return sendError(res, error);
    }
}

// POST /api/gis/leases — supervisor approves a new lease
async function createLease(req, res) {
    try {
        const data = await gisService.createLease(req.actor, req.body);
        return res.status(201).json({ status: "success", message: "Lease created and anchored successfully.", data });
    } catch (error) { return sendError(res, error); }
}

// POST /api/gis/leases/:leaseId/renew
async function renewLease(req, res) {
    try {
        const data = await gisService.renewLease(req.actor, req.params.leaseId, req.body);
        return res.status(201).json({ status: "success", message: "Renewal recorded as a new lease.", data });
    } catch (error) { return sendError(res, error); }
}

// POST /api/gis/leases/:leaseId/finalize-expiry
async function finalizeLeaseExpiry(req, res) {
    try {
        const data = await gisService.finalizeLeaseExpiry(req.actor, req.params.leaseId);
        return res.json({ status: "success", message: "Lease expiry finalized.", data });
    } catch (error) { return sendError(res, error); }
}

// POST /api/gis/leases/:leaseId/terminate
async function terminateLease(req, res) {
    try {
        const data = await gisService.terminateLease(
            req.actor,
            req.params.leaseId,
            req.body.reason
        );

        return res.json({
            status: "success",
            message: "Lease terminated successfully.",
            data
        });
    } catch (error) {
        return sendError(res, error);
    }
}


// GET /api/gis/reference-data?regionId=...
function getReferenceData(req, res) {
    try {
        const regionId = req.query.regionId || null;
        if (regionId && !["REGION-01", "REGION-02"].includes(regionId)) {
            const error = new Error("Unknown district reference."); error.statusCode = 400; throw error;
        }
        if (req.actor.role === "LAND_ADMIN_OFFICER" && regionId && regionId !== req.actor.regionId) {
            const error = new Error("You cannot view another district."); error.statusCode = 403; throw error;
        }
        return res.json({ status: "success", data: gisReferenceService.getReferenceLayers(regionId) });
    } catch (error) { return sendError(res, error); }
}

// GET /api/gis/map-data?regionId=...
function getMapData(req, res) {
    try {
        const data = gisService.getMapData(req.actor, req.query.regionId || null);
        return res.json({ status: "success", data });
    } catch (error) { return sendError(res, error); }
}

// GET /api/gis/my-leases — citizen's active leased parcels
function getMyLeases(req, res) {
    try {
        const data = gisService.getMyLeases(req.actor);
        return res.json({ status: "success", count: data.length, data });
    } catch (error) { return sendError(res, error); }
}

module.exports = {
    createZone,
    getZones,
    getMapData,
    getReferenceData,
    getMyLeases,
    updateZone,
    deactivateZone,
    updateLeasePolicy,
    validateParcel,
    getLeases,
    createLease,
    renewLease,
    finalizeLeaseExpiry,
    terminateLease
};
