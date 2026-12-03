const express = require("express");
const router = express.Router();

const actorMiddleware = require("../middleware/actor.middleware");
const { requireRole } = require("../middleware/role.middleware");

const {
    listUsers,
    listRegions,
    getCitizens,
    registerUser,
    deactivateUser,
    reactivateUser
} = require("../controllers/user.controller");

router.use(actorMiddleware);

router.get(
    "/",
    requireRole("SUPERVISORY_AUTHORITY"),
    listUsers
);

router.get(
    "/regions",
    requireRole("SUPERVISORY_AUTHORITY"),
    listRegions
);

router.get(
    "/citizens",
    requireRole("SUPERVISORY_AUTHORITY", "LAND_ADMIN_OFFICER"),
    getCitizens
);

router.post(
    "/",
    requireRole("SUPERVISORY_AUTHORITY"),
    registerUser
);

router.patch(
    "/:userId/deactivate",
    requireRole("SUPERVISORY_AUTHORITY"),
    deactivateUser
);

router.patch(
    "/:userId/reactivate",
    requireRole("SUPERVISORY_AUTHORITY"),
    reactivateUser
);

module.exports = router;