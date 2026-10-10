const db = require("./database/database");

const row = db.prepare(`
    SELECT *
    FROM lands
    WHERE land_id = ?
`).get("LR-2026-0003");

console.log("LAND:");
console.log(row);

const allocation = db.prepare(`
    SELECT *
    FROM land_events
    WHERE land_id = ?
    AND event_type = 'LAND_ALLOCATION'
    ORDER BY created_at DESC
    LIMIT 1
`).get("LR-2026-0003");

console.log("\nLATEST ALLOCATION EVENT:");
console.log(allocation);