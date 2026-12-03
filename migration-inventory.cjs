const Database = require("better-sqlite3");
const db = new Database("./database/land_records.db", { readonly: true });

console.log("\n========== USERS AND WALLETS ==========");
console.table(db.prepare(`
  SELECT user_id, name, wallet_address, role, region_id, status
  FROM users ORDER BY role, user_id
`).all());

console.log("\n========== LAND RECORDS ==========");
console.table(db.prepare(`
  SELECT land_id, survey_number, current_owner_id, owner_type,
         ownership_status, status, region_id
  FROM lands ORDER BY land_id
`).all());

console.log("\n========== HISTORY COUNTS ==========");
for (const table of [
  "land_events", "land_requests", "documents",
  "allocations", "land_leases", "audit_events"
]) {
  console.log(table, db.prepare(`SELECT COUNT(*) AS count FROM "${table}"`).get().count);
}

console.log("\n========== REGIONS AND ZONES ==========");
console.table(db.prepare("SELECT * FROM regions").all());
console.table(db.prepare("SELECT zone_id, region_id, zone_name, status FROM zones").all());

db.close();
