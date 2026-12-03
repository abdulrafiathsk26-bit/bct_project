const db = require("../../database/database");

function normalizeAddress(address) {
    if (typeof address !== "string") return null;
    const value = address.trim();
    if (!/^0x[a-fA-F0-9]{40}$/.test(value)) return null;
    return value.toLowerCase();
}

function getIdentityByWallet(walletAddress) {
    const normalizedWallet = normalizeAddress(walletAddress);
    if (!normalizedWallet) return null;
    return db.prepare(`
        SELECT user_id AS userId, name, wallet_address AS walletAddress,
               role, region_id AS regionId, status
        FROM users WHERE LOWER(wallet_address) = ? LIMIT 1
    `).get(normalizedWallet) || null;
}

function getIdentityByUserId(userId) {
    if (typeof userId !== "string" || !userId.trim()) return null;
    return db.prepare(`
        SELECT user_id AS userId, name, wallet_address AS walletAddress,
               role, region_id AS regionId, status
        FROM users WHERE user_id = ? LIMIT 1
    `).get(userId.trim()) || null;
}

module.exports = { normalizeAddress, getIdentityByWallet, getIdentityByUserId };
