const db = require("./database/database");
const blockchain = require("./backend/services/blockchain.service");

const lands = db.prepare(`
    SELECT
        land_id,
        status,
        current_owner_id,
        owner_type,
        ownership_status,
        region_id
    FROM lands
    WHERE status = 'AVAILABLE'
      AND owner_type = 'GOVERNMENT'
`).all();

(async () => {

    for (const land of lands) {

        try {

            const bc = await blockchain.getBlockchainLand(
                land.land_id
            );

            console.log("\n========================================");
            console.log("LAND:", land.land_id);
            console.log("SQLite Status:", land.status);
            console.log("SQLite Owner Type:", land.owner_type);
            console.log("SQLite Owner ID:", land.current_owner_id);
            console.log("Region:", land.region_id);
            console.log("Blockchain Status:", Number(bc[9]));
            console.log("Blockchain Owner:", bc[8]);
            console.log("Blockchain Exists:", bc[10]);
            console.log("========================================");

        } catch (error) {

            console.log("\n========================================");
            console.log("LAND:", land.land_id);
            console.log("ERROR:", error.message);
            console.log("========================================");

        }

    }

})();