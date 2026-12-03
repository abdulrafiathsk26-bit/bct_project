const Database = require("better-sqlite3");

const db = new Database("./database/land_records.db", { readonly: true });

console.log("\n========== DATABASE TABLES ==========");

const tables = db.prepare(
  "SELECT name FROM sqlite_master WHERE type = 'table' ORDER BY name"
).all();

for (const row of tables) {
  console.log("\nTABLE:", row.name);
  console.table(db.prepare(`PRAGMA table_info("${row.name}")`).all());
}

console.log("\n========== USER COUNTS ==========");

if (tables.some(t => t.name === "users")) {
  console.table(
    db.prepare("SELECT role, status, COUNT(*) AS count FROM users GROUP BY role, status").all()
  );
}

console.log("\n========== LAND RECORD COUNTS ==========");

if (tables.some(t => t.name === "land_records")) {
  console.table(
    db.prepare("SELECT status, COUNT(*) AS count FROM land_records GROUP BY status").all()
  );
}

db.close();
