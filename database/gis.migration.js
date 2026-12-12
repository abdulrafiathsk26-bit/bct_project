
const db = require("./database");

/**
 * Add a column only when it does not already exist.
 * This makes the migration safe to run on every server startup.
 */
function addColumnIfMissing(tableName, columnName, definition) {
    const columns = db.prepare(
        `PRAGMA table_info(${tableName})`
    ).all();

    const exists = columns.some(
        column => column.name === columnName
    );

    if (!exists) {
        db.exec(
            `ALTER TABLE ${tableName} ADD COLUMN ${columnName} ${definition}`
        );
    }
}

function migrateGISSchema() {
    const migration = db.transaction(() => {

        // --------------------------------------------------
        // GIS columns added to existing registry tables
        // --------------------------------------------------

        addColumnIfMissing("lands", "zone_id", "TEXT");
        addColumnIfMissing("lands", "geojson", "TEXT");
        addColumnIfMissing("lands", "geometry_hash", "TEXT");
        addColumnIfMissing("lands", "geometry_version", "INTEGER");
        addColumnIfMissing("lands", "area_precision", "INTEGER");

        addColumnIfMissing("allocations", "allocation_type", "TEXT");
        addColumnIfMissing("allocations", "allocation_tenure", "REAL");
        addColumnIfMissing("allocations", "consideration_amount", "REAL");
        addColumnIfMissing("allocations", "effective_date", "TEXT");
        addColumnIfMissing("allocations", "lease_id", "TEXT");

        // --------------------------------------------------
        // ZONES
        // --------------------------------------------------

        db.exec(`
            CREATE TABLE IF NOT EXISTS zones (
                zone_id TEXT PRIMARY KEY,

                region_id TEXT NOT NULL,

                zone_name TEXT NOT NULL,

                allowed_land_type TEXT NOT NULL,

                lease_policy TEXT NOT NULL DEFAULT 'ALLOWED',

                status TEXT NOT NULL DEFAULT 'ACTIVE',

                geojson TEXT NOT NULL,

                geometry_hash TEXT NOT NULL,

                geometry_version INTEGER NOT NULL DEFAULT 1,

                created_by TEXT NOT NULL,

                updated_by TEXT,

                created_at TEXT NOT NULL,

                updated_at TEXT NOT NULL,

                FOREIGN KEY (region_id)
                    REFERENCES regions(region_id),

                FOREIGN KEY (created_by)
                    REFERENCES users(user_id),

                FOREIGN KEY (updated_by)
                    REFERENCES users(user_id)
            );
        `);

        // Physical drawing limits are stored in square metres.
        // The selected display unit is a frontend concern only.
        addColumnIfMissing("zones", "max_zone_area_sqm", "REAL NOT NULL DEFAULT 0");
        addColumnIfMissing("zones", "min_parcel_area_sqm", "REAL NOT NULL DEFAULT 0");
        addColumnIfMissing("zones", "max_parcel_area_sqm", "REAL NOT NULL DEFAULT 0");

        // --------------------------------------------------
        // LAND LEASES
        // --------------------------------------------------

        db.exec(`
            CREATE TABLE IF NOT EXISTS land_leases (
                lease_id TEXT PRIMARY KEY,

                land_id TEXT NOT NULL,

                zone_id TEXT NOT NULL,

                allocation_id TEXT,

                lessor_id TEXT NOT NULL,

                lessee_id TEXT NOT NULL,

                allocated_by TEXT NOT NULL,

                start_date TEXT NOT NULL,

                end_date TEXT NOT NULL,

                status TEXT NOT NULL DEFAULT 'ACTIVE',

                document_id TEXT,

                termination_reason TEXT,

                terminated_by TEXT,

                terminated_at TEXT,

                created_at TEXT NOT NULL,

                updated_at TEXT NOT NULL,

                FOREIGN KEY (land_id)
                    REFERENCES lands(land_id),

                FOREIGN KEY (zone_id)
                    REFERENCES zones(zone_id),

                FOREIGN KEY (allocation_id)
                    REFERENCES allocations(allocation_id),

                FOREIGN KEY (lessor_id)
                    REFERENCES users(user_id),

                FOREIGN KEY (lessee_id)
                    REFERENCES users(user_id),

                FOREIGN KEY (allocated_by)
                    REFERENCES users(user_id),

                FOREIGN KEY (terminated_by)
                    REFERENCES users(user_id),

                FOREIGN KEY (document_id)
                    REFERENCES documents(document_id)
            );
        `);

        // --------------------------------------------------
        // LEASE LIFECYCLE EXTENSIONS (additive / idempotent)
        // --------------------------------------------------

        addColumnIfMissing("land_leases", "lessor_type", "TEXT NOT NULL DEFAULT 'CITIZEN'");
        addColumnIfMissing("land_leases", "expires_at", "TEXT");
        addColumnIfMissing("land_leases", "renewed_from", "TEXT");
        addColumnIfMissing("land_leases", "renewed_to", "TEXT");
        addColumnIfMissing("land_leases", "expiry_finalized_at", "TEXT");
        addColumnIfMissing("land_leases", "blockchain_tx_hash", "TEXT");

        // The demo's two existing region IDs now display their actual districts.
        db.prepare("UPDATE regions SET name = ? WHERE region_id = ?")
            .run("Krishna", "REGION-01");
        db.prepare("UPDATE regions SET name = ? WHERE region_id = ?")
            .run("NTR", "REGION-02");

        // --------------------------------------------------
        // INDEXES
        // --------------------------------------------------

        db.exec(`
            CREATE INDEX IF NOT EXISTS idx_zones_region
            ON zones(region_id);

            CREATE INDEX IF NOT EXISTS idx_zones_status
            ON zones(status);

            CREATE INDEX IF NOT EXISTS idx_lands_zone
            ON lands(zone_id);

            CREATE INDEX IF NOT EXISTS idx_land_leases_land
            ON land_leases(land_id);

            CREATE INDEX IF NOT EXISTS idx_land_leases_zone
            ON land_leases(zone_id);

            CREATE INDEX IF NOT EXISTS idx_land_leases_status
            ON land_leases(status);

            CREATE INDEX IF NOT EXISTS idx_allocations_lease
            ON allocations(lease_id);
        `);
    });

    migration();

    console.log("GIS database migration completed successfully.");
}

module.exports = {
    migrateGISSchema
};
