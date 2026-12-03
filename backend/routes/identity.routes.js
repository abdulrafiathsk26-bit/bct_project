const express = require("express");
const router = express.Router();
const { issueChallenge, verifyWallet } = require("../controllers/identity.controller");

router.post("/challenge", issueChallenge);
router.post("/verify", verifyWallet);

module.exports = router;
