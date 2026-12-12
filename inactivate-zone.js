const Database = require("better-sqlite3");

const db = new Database(process.argv[2]);
db.pragma("foreign_keys = ON");

const zoneId = "ZONE-2c6a17db-9cc4-4949-b984-d36cc2140009";

const result = db.transaction(() => {
    const zone = db.prepare(
        "UPDATE zones SET status = ? WHERE zone_id = ?"
    ).run("INACTIVE", zoneId);

    const parcels = db.prepare(
        "UPDATE lands SET status = ? WHERE zone_id = ?"
    ).run("INACTIVE", zoneId);

    return {
        zonesInactivated: zone.changes,
        parcelsInactivated: parcels.changes
    };
})();

console.log(result);
db.close();
