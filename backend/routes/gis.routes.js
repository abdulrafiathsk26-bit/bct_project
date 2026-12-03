
const express = require("express");

const router = express.Router();

const actorMiddleware = require("../middleware/actor.middleware");

const gisController = require("../controllers/gis.controller");

// Resolve the request identity before entering GIS controllers.
router.use(actorMiddleware);

// Read-only GIS overlays and citizen lease view
router.get("/map-data", gisController.getMapData);
router.get("/reference-data", gisController.getReferenceData);
router.get("/my-leases", gisController.getMyLeases);

// Zones
router.post("/zones", gisController.createZone);

router.get("/zones", gisController.getZones);

router.patch(
    "/zones/:zoneId",
    gisController.updateZone
);

router.patch(
    "/zones/:zoneId/lease-policy",
    gisController.updateLeasePolicy
);

// Parcel geometry validation
router.post(
    "/parcels/validate",
    gisController.validateParcel
);

// Leases
router.get(
    "/leases",
    gisController.getLeases
);

router.post("/leases", gisController.createLease);

router.post("/leases/:leaseId/renew", gisController.renewLease);

router.post("/leases/:leaseId/finalize-expiry", gisController.finalizeLeaseExpiry);

router.post(
    "/leases/:leaseId/terminate",
    gisController.terminateLease
);

module.exports = router;
