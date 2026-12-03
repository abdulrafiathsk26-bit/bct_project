const express = require("express");

const router = express.Router();

const {
    allocateLand
} = require("../controllers/allocation.controller");

const actorMiddleware =
    require("../middleware/actor.middleware");

router.post(
    "/",
    actorMiddleware,
    allocateLand
);

module.exports = router;