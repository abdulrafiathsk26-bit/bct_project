const express = require("express");

const router = express.Router();

const {
    createLand,
    getAllLands,
    getLandById
} = require("../controllers/land.controller");

router.get("/", getAllLands);
router.get("/:landId", getLandById);
const actorMiddleware =
    require("../middleware/actor.middleware");

router.post(
    "/",
    actorMiddleware,
    createLand
);

module.exports = router;