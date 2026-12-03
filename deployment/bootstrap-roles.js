require("dotenv").config();
const fs = require("fs");
const path = require("path");
const db = require("../database/database");
const { getBlockchainRole } = require("../backend/services/blockchain.service");

async function verifyInitialSupervisor() {
    const supervisor = db.prepare(`
        SELECT user_id, wallet_address, role, status
        FROM users
        WHERE role = 'SUPERVISORY_AUTHORITY' AND status = 'ACTIVE'
    `).all();

    if (supervisor.length !== 1) {
        throw new Error(`Expected exactly one active supervisor in SQLite; found ${supervisor.length}.`);
    }

    const user = supervisor[0];
    const chainRole = await getBlockchainRole(user.wallet_address);
    if (chainRole.role !== 1) {
        throw new Error(`SQLite supervisor ${user.user_id} is not a supervisor on the connected contract. Deploy the corrected contract and initialize the supervisor before continuing.`);
    }

    console.log("Supervisor verification successful.");
    console.log(`Supervisor ID: ${user.user_id}`);
    console.log(`Supervisor wallet: ${user.wallet_address}`);
    console.log("No Ganache account-index mapping was performed.");
}

verifyInitialSupervisor().catch(error => {
    console.error("SUPERVISOR VERIFICATION FAILED:", error.message);
    process.exitCode = 1;
});
