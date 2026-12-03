// Safe first-run initialization.
// This script intentionally does NOT create sample citizens or officers.
// Those users must be registered by the supervisory authority through the app.
const fs = require("fs");
const path = require("path");
const db = require("./database");
require("./schema");

const regions = [
    ["REGION-01", "Krishna", "ACTIVE"],
    ["REGION-02", "NTR", "ACTIVE"]
];
const insertRegion = db.prepare(`
    INSERT OR IGNORE INTO regions (region_id, name, status)
    VALUES (?, ?, ?)
`);

const artifactPath = path.join(__dirname, "../deployment/output/LandRegistry.json");
let deployedSupervisor = null;
if (fs.existsSync(artifactPath)) {
    try {
        deployedSupervisor = JSON.parse(fs.readFileSync(artifactPath, "utf8")).deployerAddress || null;
    } catch (error) {
        throw new Error(`Cannot read deployment artifact: ${error.message}`);
    }
}

const supervisorWallet = process.env.INITIAL_SUPERVISOR_WALLET || deployedSupervisor;
if (!supervisorWallet || !/^0x[a-fA-F0-9]{40}$/.test(supervisorWallet)) {
    throw new Error("Set INITIAL_SUPERVISOR_WALLET or deploy the contract first so its deployerAddress can initialize the supervisor.");
}

const insertSupervisor = db.prepare(`
    INSERT OR IGNORE INTO users
        (user_id, name, wallet_address, role, region_id, status)
    VALUES ('SUP-001', 'Supervisory Authority', ?, 'SUPERVISORY_AUTHORITY', NULL, 'ACTIVE')
`);

const initialize = db.transaction(() => {
    for (const region of regions) insertRegion.run(...region);
    insertSupervisor.run(supervisorWallet.toLowerCase());
});

initialize();

const supervisors = db.prepare(`
    SELECT user_id, wallet_address, role, status
    FROM users WHERE role = 'SUPERVISORY_AUTHORITY' AND status = 'ACTIVE'
`).all();

if (supervisors.length !== 1) {
    throw new Error(`Expected exactly one active supervisor; found ${supervisors.length}. Resolve supervisor records before starting the application.`);
}
if (supervisors[0].wallet_address.toLowerCase() !== supervisorWallet.toLowerCase()) {
    throw new Error("Configured supervisor wallet does not match the existing supervisor record. No existing user record was overwritten.");
}

console.log("Safe database initialization completed.");
console.log("Regions ensured: 2");
console.log("Initial supervisor: verified");
console.log("Citizens/officers created: 0 (register them through supervisor user management)");
console.log("Existing land and user records were not replaced.");
