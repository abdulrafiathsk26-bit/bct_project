// One-time migration: keep historical foreign-key references but disable
// the five old demo officer/citizen identities. Run with --apply to change DB.
const db = require("../database");
const supervisors = db.prepare(`
    SELECT user_id FROM users
    WHERE role = 'SUPERVISORY_AUTHORITY' AND status = 'ACTIVE'
`).all();
if (supervisors.length !== 1) {
    throw new Error(`Expected exactly one active supervisor; found ${supervisors.length}. Migration stopped.`);
}

const legacy = db.prepare(`
    SELECT user_id, role, wallet_address, status
    FROM users
    WHERE role IN ('CITIZEN', 'LAND_ADMIN_OFFICER') AND status = 'ACTIVE'
    ORDER BY user_id
`).all();

console.table(legacy.map(({ user_id, role, wallet_address, status }) => ({
    user_id, role, wallet_address, status, planned_status: 'INACTIVE'
})));

if (!process.argv.includes("--apply")) {
    console.log(`DRY RUN: ${legacy.length} legacy demo users would be deactivated. Re-run with --apply to apply.`);
    process.exit(0);
}

const update = db.prepare("UPDATE users SET status = 'INACTIVE' WHERE user_id = ? AND role IN ('CITIZEN', 'LAND_ADMIN_OFFICER')");
const apply = db.transaction(() => {
    for (const user of legacy) update.run(user.user_id);
});
apply();
console.log(`Deactivated ${legacy.length} legacy demo users. Records remain for land-history and foreign-key integrity.`);
console.log("Note: on-chain role revocation becomes active only after deploying the corrected contract.");
