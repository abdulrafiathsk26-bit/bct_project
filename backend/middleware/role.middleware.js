function requireRole(...allowedRoles) {
    return (req, res, next) => {
        if (!req.actor) {
            return res.status(401).json({ status: "error", message: "Authentication required." });
        }
        if (!allowedRoles.includes(req.actor.role)) {
            return res.status(403).json({ status: "error", message: "Your role is not permitted to perform this operation." });
        }
        next();
    };
}

module.exports = { requireRole };
