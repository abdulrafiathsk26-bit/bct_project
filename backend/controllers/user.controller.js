const crypto = require("crypto");
const db = require("../../database/database");
const { normalizeAddress } = require("../services/identity.service");
const {
    assignOfficer,
    assignCitizen,
    revokeUserRole
} = require("../services/blockchain.service");
const { createAuditEvent } = require("../services/audit.service");

function auditUser(userId, action, actor, details) {
    try {
        createAuditEvent({
            entityType: "USER",
            entityId: userId,
            action,
            performedBy: actor?.userId || null,
            details
        });
    } catch (error) {
        // Do not undo a confirmed blockchain/database operation
        // merely because audit recording encountered an error.
        console.error("User audit event failed:", error.message);
    }
}

function listUsers(req, res) {
    try {
        const users = db.prepare(`
            SELECT
                u.user_id AS userId,
                u.name,
                u.wallet_address AS walletAddress,
                u.role,
                u.region_id AS regionId,
                r.name AS regionName,
                u.status
            FROM users u
            LEFT JOIN regions r ON r.region_id = u.region_id
            ORDER BY u.role, u.name
        `).all();

        return res.json({
            status: "success",
            count: users.length,
            data: users
        });
    } catch (error) {
        console.error("List users failed:", error.message);
        return res.status(500).json({
            status: "error",
            message: "Unable to load users."
        });
    }
}

function listRegions(req, res) {
    try {
        const regions = db.prepare(`
            SELECT region_id AS regionId, name
            FROM regions
            WHERE status = 'ACTIVE'
            ORDER BY name
        `).all();

        return res.json({
            status: "success",
            count: regions.length,
            data: regions
        });
    } catch (error) {
        console.error("List regions failed:", error.message);
        return res.status(500).json({
            status: "error",
            message: "Unable to load active regions."
        });
    }
}

function getCitizens(req, res) {
    try {
        const citizens = db.prepare(`
            SELECT user_id AS userId, name,
                   wallet_address AS walletAddress,
                   role, region_id AS regionId, status
            FROM users
            WHERE role = 'CITIZEN' AND status = 'ACTIVE'
            ORDER BY name
        `).all();

        return res.json({
            status: "success",
            count: citizens.length,
            data: citizens
        });
    } catch (error) {
        console.error("Load citizens failed:", error.message);
        return res.status(500).json({
            status: "error",
            message: "Unable to load citizens."
        });
    }
}

async function registerUser(req, res) {
    const { name, walletAddress, role, regionId = null } = req.body || {};
    const wallet = normalizeAddress(walletAddress);
    const normalizedRole = String(role || "").trim().toUpperCase();

    if (!name || typeof name !== "string" || name.trim().length < 2) {
        return res.status(400).json({
            status: "error",
            message: "A valid user name is required."
        });
    }

    if (!wallet) {
        return res.status(400).json({
            status: "error",
            message: "A valid Ethereum wallet address is required."
        });
    }

    if (!["CITIZEN", "LAND_ADMIN_OFFICER"].includes(normalizedRole)) {
        return res.status(400).json({
            status: "error",
            message: "Only CITIZEN or LAND_ADMIN_OFFICER can be registered."
        });
    }

    if (normalizedRole === "LAND_ADMIN_OFFICER" && !regionId) {
        return res.status(400).json({
            status: "error",
            message: "An active region is required for an officer."
        });
    }

    if (normalizedRole === "CITIZEN" && regionId) {
        return res.status(400).json({
            status: "error",
            message: "Citizens cannot be assigned an administrative region."
        });
    }

    try {
        const existing = db.prepare(`
            SELECT 1 FROM users
            WHERE LOWER(wallet_address) = LOWER(?)
        `).get(wallet);

        if (existing) {
            return res.status(409).json({
                status: "error",
                message: "This wallet is already registered."
            });
        }

        if (normalizedRole === "LAND_ADMIN_OFFICER") {
            const region = db.prepare(`
                SELECT region_id
                FROM regions
                WHERE region_id = ? AND status = 'ACTIVE'
            `).get(String(regionId));

            if (!region) {
                return res.status(400).json({
                    status: "error",
                    message: "Selected region does not exist or is inactive."
                });
            }
        }

        const prefix = normalizedRole === "CITIZEN" ? "CIT" : "OFF";
        const userId = `${prefix}-${crypto.randomUUID()}`;

        db.prepare(`
            INSERT INTO users
                (user_id, name, wallet_address, role, region_id, status)
            VALUES (?, ?, ?, ?, ?, 'ACTIVE')
        `).run(
            userId,
            name.trim(),
            wallet,
            normalizedRole,
            normalizedRole === "LAND_ADMIN_OFFICER" ? String(regionId) : null
        );

        let chainResult;

        try {
            if (normalizedRole === "LAND_ADMIN_OFFICER") {
                chainResult = await assignOfficer(
                    req.actor.walletAddress,
                    wallet,
                    String(regionId)
                );
            } else {
                chainResult = await assignCitizen(
                    req.actor.walletAddress,
                    wallet
                );
            }
        } catch (chainError) {
            db.prepare("DELETE FROM users WHERE user_id = ?").run(userId);
            throw new Error(
                `Blockchain assignment failed. Registration was rolled back in the database. ${chainError.message}`
            );
        }

        const created = db.prepare(`
            SELECT user_id AS userId, name,
                   wallet_address AS walletAddress,
                   role, region_id AS regionId, status
            FROM users WHERE user_id = ?
        `).get(userId);

        auditUser(userId, "USER_REGISTERED", req.actor, {
            role: normalizedRole,
            walletAddress: wallet,
            regionId: created.regionId,
            transactionHash: chainResult?.transactionHash || null
        });

        return res.status(201).json({
            status: "success",
            message: "User registered and blockchain role assigned.",
            data: created
        });
    } catch (error) {
        console.error("User registration failed:", error.message);
        return res.status(400).json({
            status: "error",
            message: error.message
        });
    }
}

async function deactivateUser(req, res) {
    try {
        const user = db.prepare(`
            SELECT user_id AS userId, name,
                   wallet_address AS walletAddress,
                   role, region_id AS regionId, status
            FROM users
            WHERE user_id = ?
        `).get(req.params.userId);

        if (!user) {
            return res.status(404).json({
                status: "error",
                message: "User not found."
            });
        }

        if (user.role === "SUPERVISORY_AUTHORITY" ||
            user.walletAddress.toLowerCase() === req.actor.walletAddress.toLowerCase()) {
            return res.status(403).json({
                status: "error",
                message: "The supervisory authority cannot deactivate itself or another supervisor."
            });
        }

        if (!["CITIZEN", "LAND_ADMIN_OFFICER"].includes(user.role)) {
            return res.status(400).json({
                status: "error",
                message: "This account role cannot be deactivated through this operation."
            });
        }

        if (user.status !== "ACTIVE") {
            return res.status(409).json({
                status: "error",
                message: "This user is not currently active."
            });
        }

        // Revoke the on-chain role first. Do not change SQLite if this fails.
        const chainResult = await revokeUserRole(
            req.actor.walletAddress,
            user.walletAddress
        );

        const update = db.prepare(`
            UPDATE users SET status = 'INACTIVE'
            WHERE user_id = ? AND status = 'ACTIVE'
        `).run(user.userId);

        if (update.changes !== 1) {
            console.error(
                "Blockchain role revoked but database status update needs reconciliation:",
                user.userId,
                chainResult.transactionHash
            );

            return res.status(409).json({
                status: "error",
                message: "Blockchain role was revoked, but the database status could not be updated. Reconciliation is required.",
                transactionHash: chainResult.transactionHash
            });
        }

        auditUser(user.userId, "USER_DEACTIVATED", req.actor, {
            role: user.role,
            walletAddress: user.walletAddress,
            transactionHash: chainResult.transactionHash
        });

        return res.json({
            status: "success",
            message: "User deactivated and blockchain role revoked.",
            transactionHash: chainResult.transactionHash
        });
    } catch (error) {
        console.error("User deactivation failed:", error.message);
        return res.status(400).json({
            status: "error",
            message: error.message
        });
    }
}

async function reactivateUser(req, res) {
    try {
        const user = db.prepare(`
            SELECT user_id AS userId, name,
                   wallet_address AS walletAddress,
                   role, region_id AS regionId, status
            FROM users
            WHERE user_id = ?
        `).get(req.params.userId);

        if (!user) {
            return res.status(404).json({
                status: "error",
                message: "User not found."
            });
        }

        if (!["CITIZEN", "LAND_ADMIN_OFFICER"].includes(user.role)) {
            return res.status(400).json({
                status: "error",
                message: "This account role cannot be reactivated through this operation."
            });
        }

        if (user.status !== "INACTIVE") {
            return res.status(409).json({
                status: "error",
                message: "This user is not currently inactive."
            });
        }

        if (user.role === "LAND_ADMIN_OFFICER") {
            const region = db.prepare(`
                SELECT region_id
                FROM regions
                WHERE region_id = ? AND status = 'ACTIVE'
            `).get(user.regionId);

            if (!region) {
                return res.status(400).json({
                    status: "error",
                    message: "The officer's assigned region is inactive or unavailable."
                });
            }
        }

        // Restore the original role on-chain before activating in SQLite.
        let chainResult;

        if (user.role === "LAND_ADMIN_OFFICER") {
            chainResult = await assignOfficer(
                req.actor.walletAddress,
                user.walletAddress,
                user.regionId
            );
        } else {
            chainResult = await assignCitizen(
                req.actor.walletAddress,
                user.walletAddress
            );
        }

        const update = db.prepare(`
            UPDATE users SET status = 'ACTIVE'
            WHERE user_id = ? AND status = 'INACTIVE'
        `).run(user.userId);

        if (update.changes !== 1) {
            console.error(
                "Blockchain role restored but database status update needs reconciliation:",
                user.userId,
                chainResult.transactionHash
            );

            return res.status(409).json({
                status: "error",
                message: "Blockchain role was restored, but the database status could not be updated. Reconciliation is required.",
                transactionHash: chainResult.transactionHash
            });
        }

        auditUser(user.userId, "USER_REACTIVATED", req.actor, {
            role: user.role,
            walletAddress: user.walletAddress,
            regionId: user.regionId,
            transactionHash: chainResult.transactionHash
        });

        return res.json({
            status: "success",
            message: "User reactivated and blockchain role restored.",
            transactionHash: chainResult.transactionHash
        });
    } catch (error) {
        console.error("User reactivation failed:", error.message);
        return res.status(400).json({
            status: "error",
            message: error.message
        });
    }
}

module.exports = {
    listUsers,
    listRegions,
    getCitizens,
    registerUser,
    deactivateUser,
    reactivateUser
};