require("dotenv").config();

const db = require("./database/database");
const { ethers } = require("ethers");

async function main() {
    const provider = new ethers.JsonRpcProvider(
        process.env.BLOCKCHAIN_RPC_URL || "http://127.0.0.1:7546"
    );

    const accounts = (await provider.send("eth_accounts", []))
        .map(address => address.toLowerCase());

    const users = db.prepare(`
        SELECT user_id, role, wallet_address
        FROM users
        WHERE status = 'ACTIVE'
        AND role IN (
            'SUPERVISORY_AUTHORITY',
            'LAND_ADMIN_OFFICER',
            'CITIZEN'
        )
    `).all();

    console.log("Active users:", users.length);
    console.log("Ganache unlocked accounts:", accounts.length);

    for (const user of users) {
        const available = accounts.includes(
            (user.wallet_address || "").toLowerCase()
        );

        console.log(
            user.user_id,
            user.role,
            available ? "AVAILABLE" : "NOT UNLOCKED"
        );
    }

    console.log(
        "All required wallets available:",
        users.every(user =>
            accounts.includes((user.wallet_address || "").toLowerCase())
        )
    );
}

main()
    .catch(console.error)
    .finally(() => db.close());
