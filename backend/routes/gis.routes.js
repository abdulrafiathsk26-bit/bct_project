
const express = require("express");

const router = express.Router();

const actorMiddleware = require("../middleware/actor.middleware");
const { requireRole } = require("../middleware/role.middleware");

const gisController = require("../controllers/gis.controller");

// Resolve the request identity before entering GIS controllers.
router.use(actorMiddleware);

// Read-only GIS overlays. Reference layers remain available to any
// authenticated role; operational map records are restricted to GIS staff.
router.get(
    "/map-data",
    requireRole("SUPERVISORY_AUTHORITY", "LAND_ADMIN_OFFICER"),
    gisController.getMapData
);
router.get("/reference-data", gisController.getReferenceData);
router.get(
    "/my-leases",
    requireRole("CITIZEN"),
    gisController.getMyLeases
);

// Zones
router.post(
    "/zones",
    requireRole("SUPERVISORY_AUTHORITY"),
    gisController.createZone
);

router.get(
    "/zones",
    requireRole("SUPERVISORY_AUTHORITY", "LAND_ADMIN_OFFICER"),
    gisController.getZones
);

router.patch(
    "/zones/:zoneId",
    requireRole("SUPERVISORY_AUTHORITY"),
    gisController.updateZone
);

router.delete(
    "/zones/:zoneId",
    requireRole("SUPERVISORY_AUTHORITY"),
    gisController.deactivateZone
);

router.patch(
    "/zones/:zoneId/lease-policy",
    requireRole("SUPERVISORY_AUTHORITY"),
    gisController.updateLeasePolicy
);

// Parcel geometry validation
router.post(
    "/parcels/validate",
    requireRole("LAND_ADMIN_OFFICER"),
    gisController.validateParcel
);

// Leases
router.get(
    "/leases",
    requireRole("SUPERVISORY_AUTHORITY", "LAND_ADMIN_OFFICER"),
    gisController.getLeases
);

router.post(
    "/leases",
    requireRole("SUPERVISORY_AUTHORITY"),
    gisController.createLease
);

router.post(
    "/leases/:leaseId/renew",
    requireRole("SUPERVISORY_AUTHORITY"),
    gisController.renewLease
);

router.post(
    "/leases/:leaseId/finalize-expiry",
    requireRole("SUPERVISORY_AUTHORITY", "LAND_ADMIN_OFFICER"),
    gisController.finalizeLeaseExpiry
);

router.post(
    "/leases/:leaseId/terminate",
    requireRole("SUPERVISORY_AUTHORITY"),
    gisController.terminateLease
);

module.exports = router;
