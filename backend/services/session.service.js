const crypto = require("crypto");
const { ethers } = require("ethers");
const db = require("../../database/database");
const { normalizeAddress } = require("./identity.service");

const CHALLENGE_TTL_MS = 5 * 60 * 1000;
const SESSION_TTL_SECONDS = 30 * 60;
const challenges = new Map();
const TOKEN_SECRET = process.env.AUTH_TOKEN_SECRET || crypto.randomBytes(32).toString("hex");

function getActiveIdentity(walletAddress) {
    const wallet = normalizeAddress(walletAddress);
    if (!wallet) return null;
    return db.prepare(`
        SELECT user_id AS userId, name, wallet_address AS walletAddress,
               role, region_id AS regionId, status
        FROM users WHERE LOWER(wallet_address) = ? LIMIT 1
    `).get(wallet);
}

function createChallenge(walletAddress, origin) {
    const wallet = normalizeAddress(walletAddress);
    if (!wallet) throw new Error("A valid wallet address is required.");

    const now = Date.now();
    for (const [id, item] of challenges) {
        if (item.expiresAt <= now || item.used) challenges.delete(id);
    }

    const challengeId = crypto.randomUUID();
    const expiresAt = now + CHALLENGE_TTL_MS;
    const message = [
        "Blockchain Land Record Management System",
        "Wallet authentication",
        `Wallet: ${wallet}`,
        `Origin: ${origin}`,
        `Challenge: ${challengeId}`,
        `Expires: ${new Date(expiresAt).toISOString()}`,
        "Sign this message to prove control of this wallet. No blockchain transaction will be sent."
    ].join("\n");

    challenges.set(challengeId, { wallet, message, expiresAt, used: false });
    return { challengeId, message, expiresAt: new Date(expiresAt).toISOString() };
}

function signToken(payload) {
    const body = Buffer.from(JSON.stringify(payload)).toString("base64url");
    const signature = crypto.createHmac("sha256", TOKEN_SECRET).update(body).digest("base64url");
    return `${body}.${signature}`;
}

function verifyToken(token) {
    if (typeof token !== "string") return null;
    const parts = token.split(".");
    if (parts.length !== 2) return null;
    const [body, suppliedSignature] = parts;
    const expected = crypto.createHmac("sha256", TOKEN_SECRET).update(body).digest();
    let supplied;
    try { supplied = Buffer.from(suppliedSignature, "base64url"); } catch { return null; }
    if (supplied.length !== expected.length || !crypto.timingSafeEqual(supplied, expected)) return null;
    try {
        const payload = JSON.parse(Buffer.from(body, "base64url").toString("utf8"));
        if (!payload.exp || payload.exp <= Math.floor(Date.now() / 1000)) return null;
        return payload;
    } catch { return null; }
}

function verifyChallenge({ challengeId, signature }) {
    const challenge = challenges.get(challengeId);
    if (!challenge || challenge.used || challenge.expiresAt <= Date.now()) {
        throw new Error("Authentication challenge is invalid or expired. Please try again.");
    }
    if (typeof signature !== "string" || !ethers.isHexString(signature)) {
        throw new Error("A valid wallet signature is required.");
    }

    const recovered = normalizeAddress(ethers.verifyMessage(challenge.message, signature));
    if (!recovered || recovered !== challenge.wallet) {
        throw new Error("Wallet signature verification failed.");
    }

    challenge.used = true;
    challenges.delete(challengeId);

    const identity = getActiveIdentity(recovered);
    if (!identity) throw new Error("This wallet is not registered in the application.");
    if (identity.status !== "ACTIVE") throw new Error("This account is inactive.");

    const now = Math.floor(Date.now() / 1000);
    const token = signToken({
        sub: identity.userId,
        wallet: recovered,
        iat: now,
        exp: now + SESSION_TTL_SECONDS,
        jti: crypto.randomUUID()
    });

    return { token, expiresIn: SESSION_TTL_SECONDS, identity };
}

function authenticateToken(token) {
    const payload = verifyToken(token);
    if (!payload) return null;
    const identity = db.prepare(`
        SELECT user_id AS userId, name, wallet_address AS walletAddress,
               role, region_id AS regionId, status
        FROM users WHERE user_id = ? LIMIT 1
    `).get(payload.sub);
    if (!identity || identity.status !== "ACTIVE") return null;
    if (normalizeAddress(identity.walletAddress) !== normalizeAddress(payload.wallet)) return null;
    return identity;
}

module.exports = { createChallenge, verifyChallenge, authenticateToken };
