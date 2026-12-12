const Database = require("better-sqlite3");
const db = new Database(process.argv[2]);

const id = "ZONE-2c6a17db-9cc4-4949-b984-d36cc2140009";

console.log("ZONE:");
console.log(db.prepare(
    "SELECT zone_id, zone_name, status FROM zones WHERE zone_id = ?"
).get(id));

console.log("PARCELS:");
console.log(db.prepare(
    "SELECT land_id, survey_number, status FROM lands WHERE zone_id = ?"
).all(id));

db.close();
