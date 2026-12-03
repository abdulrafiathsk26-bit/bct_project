
/*
 * LAND RECORD MANAGEMENT SYSTEM — AUTOMATED TEST RUNNER
 *
 * Place this file in the project ROOT, beside package.json.
 *
 * Run:
 *   node system-test.js
 *
 * Optional real document verification:
 *   PowerShell:
 *   $env:TEST_DOCUMENT_ID="YOUR_EXISTING_DOCUMENT_ID"
 *   node system-test.js
 *
 * This runner does not create or modify land records.
 */

const fs = require("fs");
const path = require("path");

require("dotenv").config({
    path: path.join(__dirname, ".env")
});

const ROOT = __dirname;
const API_BASE =
    process.env.TEST_API_URL || "http://127.0.0.1:3000/api";

const IPFS_API =
    process.env.IPFS_API_URL || "http://127.0.0.1:5001";

const IPFS_GATEWAY =
    process.env.IPFS_GATEWAY_URL || "http://127.0.0.1:8080";

const results = [];

function record(name, passed, detail = "") {
    results.push({ name, passed, detail });
    const mark = passed ? "PASS" : "FAIL";

    console.log(
        `[${mark}] ${name}${detail ? " — " + detail : ""}`
    );
}

function skip(name, detail) {
    results.push({ name, skipped: true, detail });
    console.log(`[SKIP] ${name} — ${detail}`);
}

async function request(url, options = {}) {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 7000);

    try {
        return await fetch(url, {
            ...options,
            signal: controller.signal
        });
    } finally {
        clearTimeout(timeout);
    }
}

function findFile(startDirectory, fileName) {
    if (!fs.existsSync(startDirectory)) return null;

    const ignored = new Set([
        "node_modules",
        ".git",
        "deployment",
        "uploads",
        "documents",
        "dist",
        "build"
    ]);

    const entries = fs.readdirSync(startDirectory, {
        withFileTypes: true
    });

    for (const entry of entries) {
        if (entry.isFile() && entry.name === fileName) {
            return path.join(startDirectory, entry.name);
        }
    }

    for (const entry of entries) {
        if (
            entry.isDirectory() &&
            !ignored.has(entry.name)
        ) {
            const found = findFile(
                path.join(startDirectory, entry.name),
                fileName
            );

            if (found) return found;
        }
    }

    return null;
}

async function run() {
    console.log("\n==========================================");
    console.log(" LAND RECORD SYSTEM — AUTOMATED TESTS");
    console.log("==========================================\n");

    // 1. Backend health
    let backendOnline = false;

    try {
        const response = await request(
            `${API_BASE}/health`
        );

        const data = await response.json();

        backendOnline =
            response.ok &&
            data.status === "ok";

        record(
            "Backend health",
            backendOnline,
            `HTTP ${response.status}`
        );
    } catch (error) {
        record(
            "Backend health",
            false,
            error.message
        );
    }

    // 2. API route registration and invalid-ID handling
    if (backendOnline) {
        try {
            const response = await request(
                `${API_BASE}/documents/__AUTOMATED_TEST_NONEXISTENT__/verify`
            );

            const data = await response.json();

            record(
                "Document verification route",
                response.status === 404 &&
                    data.verified === false,
                `HTTP ${response.status}; nonexistent ID handled`
            );
        } catch (error) {
            record(
                "Document verification route",
                false,
                error.message
            );
        }

        // 3. Blockchain API
        try {
            const response = await request(
                `${API_BASE}/blockchain/status`
            );

            const data = await response.json();
            const chain =
                data.blockchain ||
                data.data ||
                data;

            const chainId = String(
                chain.chainId ?? ""
            );

            record(
                "Blockchain API status",
                response.ok &&
                    (data.status === "connected" ||
                     data.status === "success"),
                `HTTP ${response.status}; chain ID ${chainId || "not returned"}`
            );

            record(
                "Backend reports chain ID 1337",
                chainId === "1337",
                `Reported: ${chainId || "missing"}`
            );
        } catch (error) {
            record(
                "Blockchain API status",
                false,
                error.message
            );

            record(
                "Backend reports chain ID 1337",
                false,
                "Could not retrieve blockchain status"
            );
        }
    } else {
        skip("Document verification route", "Backend is offline");
        skip("Blockchain API status", "Backend is offline");
        skip("Backend reports chain ID 1337", "Backend is offline");
    }

    // 4. Direct blockchain and deployed contract checks
    try {
        const blockchain = require(
            path.join(
                ROOT,
                "backend",
                "services",
                "blockchain.service.js"
            )
        );

        const status =
            await blockchain.getBlockchainStatus();

        record(
            "Ganache RPC connection",
            !!status,
            `Block number: ${status.blockNumber}`
        );

        record(
            "Ganache chain ID",
            String(status.chainId) === "1337",
            `Chain ID: ${status.chainId}`
        );

        record(
            "Ganache network ID",
            String(status.networkId) ===
                String(status.configuredNetworkId),
            `Actual: ${status.networkId}; configured: ${status.configuredNetworkId}`
        );

        const address =
            blockchain.contractAddress;

        const code =
            await blockchain.provider.getCode(address);

        record(
            "Smart contract deployed",
            !!address &&
                /^0x[0-9a-f]+$/i.test(code) &&
                code !== "0x",
            `Address: ${address}`
        );

        // Read-only contract call: no transaction is sent.
        const contractAddress =
            await blockchain.contract.getAddress();

        record(
            "Smart contract readable",
            contractAddress.toLowerCase() ===
                address.toLowerCase(),
            `Contract: ${contractAddress}`
        );
    } catch (error) {
        record(
            "Ganache / contract checks",
            false,
            error.message
        );
    }

    // 5. SQLite read-only database check
    try {
        const documentService = require(
            path.join(
                ROOT,
                "backend",
                "services",
                "document.service.js"
            )
        );

        // A deliberately nonexistent ID forces a read query.
        // It does not insert, update, or delete anything.
        const result =
            documentService.getDocumentById(
                "__AUTOMATED_TEST_NONEXISTENT__"
            );

        record(
            "SQLite document lookup",
            result === null || result === undefined,
            result
                ? "Unexpected matching test ID exists"
                : "Read query completed; no test record found"
        );
    } catch (error) {
        record(
            "SQLite document lookup",
            false,
            error.message
        );
    }

    // 6. IPFS daemon API
    try {
        const response = await request(
            `${IPFS_API}/api/v0/version`,
            { method: "POST" }
        );

        const data = await response.json();

        record(
            "IPFS daemon API",
            response.ok && !!data.Version,
            data.Version
                ? `IPFS version ${data.Version}`
                : `HTTP ${response.status}`
        );
    } catch (error) {
        record(
            "IPFS daemon API",
            false,
            error.message
        );
    }

    // 7. IPFS gateway reachability
    try {
        const response = await request(IPFS_GATEWAY);

        record(
            "IPFS gateway",
            response.status < 500,
            `HTTP ${response.status}`
        );
    } catch (error) {
        record(
            "IPFS gateway",
            false,
            error.message
        );
    }

    // 8. Optional real document three-way verification
    const documentId =
        process.env.TEST_DOCUMENT_ID;

    if (documentId && backendOnline) {
        try {
            const response = await request(
                `${API_BASE}/documents/${encodeURIComponent(documentId)}/verify`
            );

            const data = await response.json();

            record(
                "Real document three-way integrity",
                response.ok && data.verified === true,
                data.message ||
                    `HTTP ${response.status}`
            );
        } catch (error) {
            record(
                "Real document three-way integrity",
                false,
                error.message
            );
        }
    } else {
        skip(
            "Real document three-way integrity",
            "Set TEST_DOCUMENT_ID to an existing final document ID"
        );
    }

    // 9. Frontend source checks
    const appFile =
        findFile(ROOT, "app.js");

    const htmlFile =
        findFile(ROOT, "index.html");

    if (appFile) {
        const app = fs.readFileSync(
            appFile,
            "utf8"
        );

        record(
            "Frontend API configuration",
            /API_BASE/.test(app),
            path.relative(ROOT, appFile)
        );

        record(
            "Wallet signature implementation",
            /personal_sign/.test(app) &&
                /requestWalletSignature/.test(app),
            "Signature code present"
        );

        record(
            "Wallet account-change listener",
            /accountsChanged/.test(app),
            "Listener present"
        );

        record(
            "Wallet chain-change listener",
            /chainChanged/.test(app),
            "Listener present"
        );

        record(
            "Legacy hardcoded IPFS loopback URL absent",
            !/127\.0\.0\.1:8080/.test(app) &&
                !/localhost:8080/.test(app),
            "Checks frontend source"
        );

        record(
            "Obsolete documentContent reference absent",
            !/documentContent/.test(app),
            "Checks frontend source"
        );

        // A static warning only: this does not execute browser code.
        const chainListeners =
            (app.match(/\.on\s*\(\s*["']chainChanged["']/g) || [])
                .length;

        record(
            "No duplicate chainChanged registrations",
            chainListeners === 1,
            `Found ${chainListeners} registration(s)`
        );
    } else {
        skip(
            "Frontend source checks",
            "Could not locate app.js automatically"
        );
    }

    if (htmlFile) {
        const html = fs.readFileSync(
            htmlFile,
            "utf8"
        );

        record(
            "Frontend document results container",
            /id=["']documentResults["']/.test(html),
            path.relative(ROOT, htmlFile)
        );
    } else {
        skip(
            "Frontend HTML check",
            "Could not locate index.html automatically"
        );
    }

    // 10. JavaScript syntax checks for backend files
    try {
        const { execFileSync } =
            require("child_process");

        const backendDirectory =
            path.join(ROOT, "backend");

        const jsFiles = [];

        function collectJs(directory) {
            if (!fs.existsSync(directory)) return;

            for (const entry of fs.readdirSync(
                directory,
                { withFileTypes: true }
            )) {
                const fullPath =
                    path.join(directory, entry.name);

                if (
                    entry.isDirectory() &&
                    entry.name !== "node_modules"
                ) {
                    collectJs(fullPath);
                } else if (
                    entry.isFile() &&
                    entry.name.endsWith(".js")
                ) {
                    jsFiles.push(fullPath);
                }
            }
        }

        collectJs(backendDirectory);

        let syntaxErrors = [];

        for (const file of jsFiles) {
            try {
                execFileSync(
                    process.execPath,
                    ["--check", file],
                    { stdio: "pipe" }
                );
            } catch (error) {
                syntaxErrors.push(
                    path.relative(ROOT, file)
                );
            }
        }

        record(
            "Backend JavaScript syntax",
            syntaxErrors.length === 0,
            syntaxErrors.length
                ? `Errors: ${syntaxErrors.join(", ")}`
                : `${jsFiles.length} files checked`
        );
    } catch (error) {
        record(
            "Backend JavaScript syntax",
            false,
            error.message
        );
    }

    // Final report
    console.log("\n==========================================");
    console.log(" FINAL TEST SUMMARY");
    console.log("==========================================");

    const passed =
        results.filter(item => item.passed).length;

    const failed =
        results.filter(item => item.passed === false).length;

    const skipped =
        results.filter(item => item.skipped).length;

    console.log(`PASSED : ${passed}`);
    console.log(`FAILED : ${failed}`);
    console.log(`SKIPPED: ${skipped}`);
    console.log("------------------------------------------");

    if (failed === 0) {
        console.log("No failures in the checks that ran.");
    } else {
        console.log("Failures detected. Review the FAIL lines above.");
    }

    console.log("==========================================\n");

    process.exitCode = failed > 0 ? 1 : 0;
}

run().catch(error => {
    console.error("\nTEST RUNNER CRASHED:", error);
    process.exitCode = 1;
});
