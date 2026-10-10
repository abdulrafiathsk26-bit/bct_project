const db = require("./database/database");

console.log("\n=== LATEST DOCUMENTS ===\n");

const rows = db.prepare(`
    SELECT
        document_id,
        land_id,
        request_id,
        transaction_id,
        document_type,
        file_path,
        blockchain_reference,
        created_at
    FROM documents
    ORDER BY created_at DESC
`).all();

console.table(rows);

console.log("\n=== DOC-2026-0009 ===\n");

const target = db.prepare(`
    SELECT *
    FROM documents
    WHERE document_id = ?
`).all("DOC-2026-0009");

console.table(target);