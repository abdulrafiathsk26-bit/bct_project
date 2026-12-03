const documentService =
    require("../services/document.service");

const {
    verifyIPFSDocument
} = require("../services/document.service");
const {
    getBlockchainDocument
} = require("../services/blockchain.service");
// =========================================================
// CREATE FINAL DOCUMENT
// =========================================================

async function createDocument(req, res) {

    try {

        const result =
            await documentService.createDocument(
                req.body
            );

        return res.status(201).json({

            status: "success",

            message:
                "Document generated, hashed, uploaded to IPFS, and anchored on blockchain.",

            data:
                result

        });

    } catch (error) {

        console.error(
            "Create document error:",
            error.message
        );

        return res.status(
            error.statusCode || 500
        ).json({

            status: "error",

            message:
                error.message

        });

    }

}


// =========================================================
// CREATE PRELIMINARY DOCUMENT
// =========================================================

async function createPreliminaryDocument(
    req,
    res
) {

    try {

        const result =
            await documentService.createPreliminaryDocument(
                req.body
            );

        return res.status(201).json({

            status: "success",

            message:
                "Preliminary document generated successfully.",

            data:
                result

        });

    } catch (error) {

        console.error(
            "Create preliminary document error:",
            error.message
        );

        return res.status(
            error.statusCode || 500
        ).json({

            status: "error",

            message:
                error.message

        });

    }

}


// =========================================================
// GET DOCUMENT DETAILS
// =========================================================

function getDocumentById(
    req,
    res
) {

    try {

        const document =
            documentService.getDocumentById(
                req.params.documentId
            );

        if (!document) {

            return res.status(404).json({

                status: "error",

                message:
                    "Document not found."

            });

        }

        return res.json({

            status: "success",

            data:
                document

        });

    } catch (error) {

        console.error(
            "Get document error:",
            error.message
        );

        return res.status(
            error.statusCode || 500
        ).json({

            status: "error",

            message:
                error.message

        });

    }

}
// =========================================================
// VERIFY DOCUMENT INTEGRITY
// =========================================================



async function verifyDocumentIntegrity(req, res) {
    const documentId = req.params.documentId;

    const checks = {
        sqliteRecordFound: false,
        sqliteMetadataAvailable: false,
        ipfsContentMatchesSqliteHash: false,
        blockchainRecordFound: false,
        blockchainExists: false,
        blockchainDocumentIdMatches: false,
        blockchainHashMatchesSqlite: false,
        blockchainCidMatchesSqlite: false
    };

    try {
        // Read the existing SQLite record.
        const document =
            documentService.getDocumentById(documentId);

        if (!document) {
            return res.status(404).json({
                status: "failed",
                verified: false,
                documentId,
                checks,
                message: "Document not found in SQLite."
            });
        }

        checks.sqliteRecordFound = true;

        if (!document.sha256Hash || !document.ipfsCid) {
            return res.status(200).json({
                status: "failed",
                verified: false,
                documentId,
                checks,
                message:
                    "SQLite record is missing its SHA-256 hash or IPFS CID."
            });
        }

        checks.sqliteMetadataAvailable = true;

        // Check IPFS independently.
        let ipfsResult = null;
        let ipfsError = null;

        try {
            ipfsResult =
                await verifyIPFSDocument(document);

            checks.ipfsContentMatchesSqliteHash =
                ipfsResult?.verified === true;

        } catch (error) {
            ipfsError = error.message;
        }

        // Check blockchain independently, even if IPFS failed.
        let chainDocument = null;
        let blockchainError = null;

        try {
            chainDocument =
                await getBlockchainDocument(documentId);

            checks.blockchainRecordFound =
                !!chainDocument;

        } catch (error) {
            blockchainError = error.message;
        }

        if (chainDocument) {
            // Ethers Result: use named fields, with tuple fallbacks.
            const chainValue = (name, index) => {
                if (chainDocument[name] !== undefined) {
                    return chainDocument[name];
                }

                return chainDocument[index];
            };

            const chainDocumentId =
                chainValue("documentId", 0);

            const chainHash =
                chainValue("sha256Hash", 4);

            const chainCid =
                chainValue("ipfsCid", 5);

            const chainExists =
                chainValue("exists", 6);

            checks.blockchainExists =
                chainExists === true;

            checks.blockchainDocumentIdMatches =
                String(chainDocumentId || "") ===
                String(document.documentId || documentId);

            checks.blockchainHashMatchesSqlite =
                String(chainHash || "").toLowerCase() ===
                String(document.sha256Hash).toLowerCase();

            checks.blockchainCidMatchesSqlite =
                String(chainCid || "") ===
                String(document.ipfsCid);
        }

        const verified =
            checks.sqliteRecordFound &&
            checks.sqliteMetadataAvailable &&
            checks.ipfsContentMatchesSqliteHash &&
            checks.blockchainRecordFound &&
            checks.blockchainExists &&
            checks.blockchainDocumentIdMatches &&
            checks.blockchainHashMatchesSqlite &&
            checks.blockchainCidMatchesSqlite;

        let message;

        if (verified) {
            message =
                "Verified: IPFS content, SQLite metadata and blockchain record all match.";
        } else if (ipfsError && blockchainError) {
            message =
                `IPFS verification failed: ${ipfsError}. Blockchain verification failed: ${blockchainError}`;
        } else if (ipfsError) {
            message =
                `IPFS verification failed: ${ipfsError}`;
        } else if (blockchainError) {
            message =
                `Blockchain record could not be verified: ${blockchainError}`;
        } else if (!checks.blockchainExists) {
            message =
                "The blockchain document record does not exist.";
        } else if (!checks.blockchainHashMatchesSqlite) {
            message =
                "The blockchain SHA-256 hash does not match SQLite.";
        } else if (!checks.blockchainCidMatchesSqlite) {
            message =
                "The blockchain IPFS CID does not match SQLite.";
        } else if (!checks.ipfsContentMatchesSqliteHash) {
            message =
                "The retrieved IPFS content does not match the SHA-256 hash stored in SQLite.";
        } else {
            message =
                "Document integrity verification failed. One or more checks did not pass.";
        }

        return res.status(200).json({
            status: verified ? "success" : "failed",
            verified,
            documentId,
            cid: document.ipfsCid,
            sha256Hash:
                ipfsResult?.sha256Hash || document.sha256Hash,
            checks,
            message
        });

    } catch (error) {
        console.error(
            "Document integrity verification error:",
            error
        );

        return res.status(500).json({
            status: "error",
            verified: false,
            documentId,
            checks,
            message:
                error.message ||
                "Unexpected document integrity verification error."
        });
    }
}

// =========================================================
// DOWNLOAD / OPEN PDF
// =========================================================

async function downloadDocument(
    req,
    res
) {

    try {

        const document =
            documentService.getDocumentById(
                req.params.documentId
            );

        if (!document) {

            return res.status(404).json({

                status: "error",

                message:
                    "Document not found."

            });

        }

                const filePath =
            documentService.resolveDocumentFilePath(
                document
            );

        if (!filePath) {
            if (
                !document.ipfsCid ||
                !document.sha256Hash
            ) {
                return res.status(404).json({
                    status: "error",
                    message:
                        "The local PDF is missing and no verifiable IPFS copy is available."
                });
            }

            const verifiedDocument =
                await verifyIPFSDocument(document);

            res.setHeader(
                "Content-Type",
                "application/pdf"
            );

            res.setHeader(
                "Content-Disposition",
                `inline; filename="${document.documentId}.pdf"`
            );

            res.setHeader(
                "Cache-Control",
                "no-store"
            );

            res.setHeader(
                "X-Document-Source",
                "IPFS-VERIFIED"
            );

            return res.send(
                verifiedDocument.buffer
            );
        }

        const safeFileName =
            `${document.documentId}.pdf`;

        res.setHeader(
            "Content-Type",
            "application/pdf"
        );

        res.setHeader(
            "Content-Disposition",
            `inline; filename="${safeFileName}"`
        );

        res.setHeader(
            "Cache-Control",
            "no-store"
        );

        return res.sendFile(
            filePath
        );

    } catch (error) {

        console.error(
            "Download document error:",
            error.message
        );

        return res.status(
            error.statusCode || 500
        ).json({

            status: "error",

            message:
                error.message

        });

    }

}


// =========================================================
// GET LAND DOCUMENTS
// =========================================================

function getDocumentsByLand(
    req,
    res
) {

    try {

        const documents =
            documentService.getDocumentsByLand(
                req.params.landId
            );

        return res.json({

            status: "success",

            count:
                documents.length,

            data:
                documents

        });

    } catch (error) {

        console.error(
            "Get land documents error:",
            error.message
        );

        return res.status(
            error.statusCode || 500
        ).json({

            status: "error",

            message:
                error.message

        });

    }

}


// =========================================================
// GET REQUEST DOCUMENTS
// =========================================================

function getDocumentsByRequest(
    req,
    res
) {

    try {

        const documents =
            documentService.getDocumentsByRequest(
                req.params.requestId
            );

        return res.json({

            status: "success",

            count:
                documents.length,

            data:
                documents

        });

    } catch (error) {

        console.error(
            "Get request documents error:",
            error.message
        );

        return res.status(
            error.statusCode || 500
        ).json({

            status: "error",

            message:
                error.message

        });

    }

}


// =========================================================
// EXPORTS
// =========================================================

module.exports = {

    createDocument,
    
    createPreliminaryDocument,
    
    getDocumentById,
    
    getDocumentsByLand,
    
    getDocumentsByRequest,
    
    downloadDocument,
    
    verifyDocumentIntegrity
};