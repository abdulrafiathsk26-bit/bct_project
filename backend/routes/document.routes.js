
const express = require("express");
const router = express.Router();

const {
    createDocument,
    createPreliminaryDocument,
    getDocumentById,
    getDocumentsByLand,
    getDocumentsByRequest,
    downloadDocument,
    verifyDocumentIntegrity
} = require("../controllers/document.controller");

// =====================================================
// DOCUMENT ROUTES
// Mounted at: /api/documents
// =====================================================

// POST /api/documents
// Create a document.
router.post("/", createDocument);

// POST /api/documents/preliminary
// Create a preliminary document.
router.post("/preliminary", createPreliminaryDocument);

// GET /api/documents/land/:landId
// Retrieve all documents associated with a land record.
router.get("/land/:landId", getDocumentsByLand);

// GET /api/documents/request/:requestId
// Retrieve all documents associated with a request.
router.get("/request/:requestId", getDocumentsByRequest);

// GET /api/documents/:documentId/verify
// Verify IPFS content and its on-chain document reference.
router.get(
    "/:documentId/verify",
    verifyDocumentIntegrity
);

// GET /api/documents/:documentId/download
// Open or download the generated PDF.
// Keep this route before /:documentId.
router.get("/:documentId/download", downloadDocument);

// GET /api/documents/:documentId
// Retrieve a single document's details.
router.get("/:documentId", getDocumentById);

module.exports = router;
