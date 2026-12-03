const { authenticateToken } = require("../services/session.service");

function actorMiddleware(req, res, next) {
    try {
        const authorization = req.get("Authorization") || "";
        const match = authorization.match(/^Bearer\s+(.+)$/i);
        if (!match) {
            return res.status(401).json({ status: "error", message: "A valid bearer session is required." });
        }

        const actor = authenticateToken(match[1]);
        if (!actor) {
            return res.status(401).json({ status: "error", message: "Session is invalid, expired, or the account is inactive. Please sign in again." });
        }

        req.actor = actor;
        next();
    } catch (error) {
        console.error("Actor authentication error:", error.message);
        return res.status(401).json({ status: "error", message: "Unable to authenticate this request." });
    }
}

module.exports = actorMiddleware;
