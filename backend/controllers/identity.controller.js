const { createChallenge, verifyChallenge } = require("../services/session.service");

function issueChallenge(req, res) {
    try {
        const { walletAddress } = req.body || {};
        const origin = req.get("origin") || `${req.protocol}://${req.get("host")}`;
        const challenge = createChallenge(walletAddress, origin);
        return res.json({ status: "success", data: challenge });
    } catch (error) {
        return res.status(400).json({ status: "error", message: error.message });
    }
}

function verifyWallet(req, res) {
    try {
        const result = verifyChallenge(req.body || {});
        return res.json({ status: "success", data: result });
    } catch (error) {
        return res.status(401).json({ status: "error", message: error.message });
    }
}

module.exports = { issueChallenge, verifyWallet };
