const { CID } = require("multiformats/cid");
const fs = require("fs");
const path = require("path");
const crypto = require("crypto");

const IPFS_API_URL = (
    process.env.IPFS_API_URL ||
    "http://127.0.0.1:5001/api/v0"
).replace(/\/+$/, "");

async function ipfsRequest(endpoint, options = {}) {
    let response;

    try {
        response = await fetch(
            `${IPFS_API_URL}/${endpoint}`,
            {
                ...options,
                headers: {
                    Origin: "http://127.0.0.1:5001",
                    ...(options.headers || {})
                },
                signal: AbortSignal.timeout(30000)
            }
        );
    } catch (error) {
        throw new Error(
            `Cannot connect to IPFS at ${IPFS_API_URL}: ${error.message}`
        );
    }

    if (!response.ok) {
        const message = await response.text();

        throw new Error(
            `IPFS ${endpoint} failed (${response.status}): ${message}`
        );
    }

    return response;
}

function validateCid(cid) {
    if (typeof cid !== "string" || !cid.trim()) {
        throw new Error("IPFS did not return a CID string.");
    }

    const value = cid.trim();

    try {
        const parsed = CID.parse(value);

        return parsed.toString();
    } catch (error) {
        throw new Error(
            `IPFS returned an invalid CID: ${value}. ${error.message}`
        );
    }
}

async function uploadFileToIPFS(filePath) {
    if (!filePath || !fs.existsSync(filePath)) {
        throw new Error("Document file does not exist.");
    }

    const fileBuffer = fs.readFileSync(filePath);
    const filename = path.basename(filePath);

    const form = new FormData();

    form.append(
        "file",
        new Blob([fileBuffer], {
            type: "application/pdf"
        }),
        filename
    );

    const response = await ipfsRequest(
        "add?pin=true",
        {
            method: "POST",
            body: form
        }
    );

    const responseText = await response.text();
    const lines = responseText
        .trim()
        .split(/\r?\n/)
        .filter(Boolean);

    let result;

    try {
        result = JSON.parse(lines[lines.length - 1]);
    } catch {
        throw new Error(
            "IPFS returned an invalid upload response."
        );
    }

    if (!result.Hash) {
        throw new Error(
            "IPFS upload response did not contain a CID."
        );
    }

    console.log("IPFS RAW UPLOAD RESPONSE:", result);
    console.log("IPFS RETURNED HASH:", JSON.stringify(result.Hash));
    return {
        cid: validateCid(result.Hash),
        name: result.Name || filename,
        size: result.Size || String(fileBuffer.length),
        sha256: crypto
            .createHash("sha256")
            .update(fileBuffer)
            .digest("hex")
    };
}

async function getFileFromIPFS(cid) {
    const validCid = validateCid(cid);

    const response = await ipfsRequest(
        `cat?arg=${encodeURIComponent(validCid)}`,
        { method: "POST" }
    );

    return Buffer.from(
        await response.arrayBuffer()
    );
}

async function getIPFSStatus() {
    const response = await ipfsRequest(
        "id",
        { method: "POST" }
    );

    return response.json();
}

module.exports = {
    uploadFileToIPFS,
    getFileFromIPFS,
    getIPFSStatus
};
