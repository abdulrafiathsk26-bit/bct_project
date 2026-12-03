const db = require("../../database/database");

const { getIdentityByUserId } = require("./identity.service");
const { getLandById } = require("./land.service");

const {
    proposeTransfer: proposeTransferOnBlockchain,
    acceptTransfer: acceptTransferOnBlockchain,
    approveTransfer: approveTransferOnBlockchain,
    rejectTransfer: rejectTransferOnBlockchain,

    proposeLandUpdate: proposeLandUpdateOnBlockchain,
    approveLandUpdate: approveLandUpdateOnBlockchain,
    rejectLandUpdate: rejectLandUpdateOnBlockchain,

    getBlockchainLand,
    getBlockchainTransfer,
    getBlockchainLandUpdate
} = require("./blockchain.service");

const {
    createPreliminaryDocument,
    createDocument,
    updatePreliminaryDocumentStatus,
    getDocumentsByRequest
} = require("./document.service");

// =========================================================
// CONSTANTS
// =========================================================

const REQUEST_TYPES = {
    OWNERSHIP_TRANSFER: "OWNERSHIP_TRANSFER",
    AREA_MODIFICATION: "AREA_MODIFICATION",
    LAND_USE_MODIFICATION: "LAND_USE_MODIFICATION",
    LAND_TYPE_MODIFICATION: "LAND_TYPE_MODIFICATION",
    OTHER_MODIFICATION: "OTHER_MODIFICATION"
};

const REQUEST_STATUS = {
    DRAFT: "DRAFT",
    PENDING_BUYER_ACCEPTANCE: "PENDING_BUYER_ACCEPTANCE",
    PENDING_AUTHORITY_REVIEW: "PENDING_AUTHORITY_REVIEW",
    APPROVED: "APPROVED",
    REJECTED: "REJECTED",
    COMPLETED: "COMPLETED"
};

const UPDATE_TYPES = {
    AREA_MODIFICATION: 1,
    LAND_USE_MODIFICATION: 2,
    LAND_TYPE_MODIFICATION: 3,
    OTHER_MODIFICATION: 4
};


// =========================================================
// HELPERS
// =========================================================

function fail(message, statusCode = 400) {
    const error = new Error(message);
    error.statusCode = statusCode;
    throw error;
}

// Deactivated citizens retain ownership/history, but cannot participate in
// any new or pending land transaction. Keep this check server-side.
function requireActiveCitizen(userId, label = "Citizen") {
    const user = getIdentityByUserId(userId);

    if (!user) {
        fail(`${label} account was not found.`, 404);
    }

    if (user.role !== "CITIZEN" || user.status !== "ACTIVE" || !user.walletAddress) {
        fail(`${label} account must be an active citizen with a registered wallet.`, 403);
    }

    return user;
}

function now() {
    return new Date().toISOString();
}

function createAuditSafely(payload) {
    try {
        const audit = require("./audit.service");

        if (typeof audit.createAuditEvent === "function") {
            audit.createAuditEvent(payload);
        }
    } catch (error) {
        console.warn(
            "Audit event could not be created:",
            error.message
        );
    }
}

function generateRequestId() {
    const year = new Date().getFullYear();
    const prefix = `REQ-${year}-`;

    const row = db.prepare(`
        SELECT request_id
        FROM land_requests
        WHERE request_id LIKE ?
        ORDER BY CAST(
            SUBSTR(request_id, ?) AS INTEGER
        ) DESC
        LIMIT 1
    `).get(`${prefix}%`, prefix.length + 1);

    const lastNumber = row
        ? Number(row.request_id.slice(prefix.length))
        : 0;

    if (!Number.isSafeInteger(lastNumber) || lastNumber < 0) {
        fail("Could not generate a valid request ID.", 500);
    }

    return `${prefix}${String(lastNumber + 1).padStart(4, "0")}`;
}

function getUpdateType(requestType) {
    const updateTypes = {
        AREA_MODIFICATION: 1,
        LAND_USE_MODIFICATION: 2,
        LAND_TYPE_MODIFICATION: 3,
        OTHER_MODIFICATION: 4
    };

    return Object.prototype.hasOwnProperty.call(
        updateTypes,
        requestType
    )
        ? updateTypes[requestType]
        : null;
}

// =========================================================
// GET REQUEST
// =========================================================

function getRequestById(requestId) {

    if (!requestId) {
        fail("Request ID is required.");
    }

    return db.prepare(`
        SELECT
            request_id AS requestId,
            land_id AS landId,
            request_type AS requestType,
            requester_id AS requesterId,
            seller_id AS sellerId,
            buyer_id AS buyerId,

            reason,
            agreed_amount,

            current_area AS currentArea,
            requested_area AS requestedArea,

            current_area_unit AS currentAreaUnit,
            requested_area_unit AS requestedAreaUnit,

            current_land_use AS currentLandUse,
            requested_land_use AS requestedLandUse,

            current_land_type AS currentLandType,
            requested_land_type AS requestedLandType,

            requested_details AS requestedDetails,

            preliminary_document_id AS preliminaryDocumentId,

            status,

            validation_result AS validationResult,
            validation_message AS validationMessage,

            reviewed_by AS reviewedBy,
            review_notes AS reviewNotes,

            proposed_at AS proposedAt,
            validated_at AS validatedAt,
            reviewed_at AS reviewedAt,
            approved_at AS approvedAt,
            completed_at AS completedAt,

            created_at AS createdAt,
            updated_at AS updatedAt

        FROM land_requests
        WHERE request_id = ?
    `).get(requestId) || null;
}


// =========================================================
// GET REQUESTS
// =========================================================

function getRequests(filters = {}) {

    let sql = `
        SELECT
            request_id AS requestId,
            land_id AS landId,
            request_type AS requestType,
            requester_id AS requesterId,
            seller_id AS sellerId,
            buyer_id AS buyerId,
            reason,
            agreed_amount,
            current_area AS currentArea,
            requested_area AS requestedArea,
            current_area_unit AS currentAreaUnit,
            requested_area_unit AS requestedAreaUnit,
            current_land_use AS currentLandUse,
            requested_land_use AS requestedLandUse,
            current_land_type AS currentLandType,
            requested_land_type AS requestedLandType,
            requested_details AS requestedDetails,
            preliminary_document_id AS preliminaryDocumentId,
            status,
            validation_result AS validationResult,
            validation_message AS validationMessage,
            reviewed_by AS reviewedBy,
            review_notes AS reviewNotes,
            proposed_at AS proposedAt,
            validated_at AS validatedAt,
            reviewed_at AS reviewedAt,
            approved_at AS approvedAt,
            completed_at AS completedAt,
            created_at AS createdAt,
            updated_at AS updatedAt
        FROM land_requests
    `;

    const conditions = [];
    const params = [];

    if (filters.status) {
        conditions.push("status = ?");
        params.push(filters.status);
    }

    if (filters.landId) {
        conditions.push("land_id = ?");
        params.push(filters.landId);
    }

    if (filters.requesterId) {
        conditions.push("requester_id = ?");
        params.push(filters.requesterId);
    }

    if (filters.requestType) {
        conditions.push("request_type = ?");
        params.push(filters.requestType);
    }

    if (conditions.length) {
        sql += `
            WHERE ${conditions.join(" AND ")}
        `;
    }

    sql += `
        ORDER BY created_at DESC
    `;

    return db.prepare(sql).all(...params);
}


// =========================================================
// CREATE REQUEST
// =========================================================

async function createRequest(payload) {

    const {
        requestType,
        landId,
        requesterId,

        sellerId = null,
        buyerId = null,

        reason = "",
        agreedAmount = null,

        requestedArea = null,
        requestedAreaUnit = null,

        requestedLandUse = null,
        requestedLandType = null,

        requestedDetails = null
    } = payload;

    if (!Object.values(REQUEST_TYPES).includes(requestType)) {
        fail(
            `Unsupported request type: ${requestType}`
        );
    }

    if (!landId) {
        fail("Land ID is required.");
    }

    if (!requesterId) {
        fail("Requester ID is required.");
    }

    if (
    requestType === REQUEST_TYPES.AREA_MODIFICATION
    ) {
    const area = Number(requestedArea);

    if (
        requestedArea === null ||
        requestedArea === undefined ||
        String(requestedArea).trim() === "" ||
        !Number.isSafeInteger(area) ||
        area <= 0
    ) {
        fail(
            "Requested area must be a positive safe integer."
        );
    }

    if (
        typeof requestedAreaUnit !== "string" ||
        !requestedAreaUnit.trim()
    ) {
        fail("Requested area unit is required.");
    }
    }

    if (
    requestType === REQUEST_TYPES.LAND_USE_MODIFICATION &&
    (
        typeof requestedLandUse !== "string" ||
        !requestedLandUse.trim()
    )
    ) {
    fail("Requested land use is required.");
    }

    if (
    requestType === REQUEST_TYPES.LAND_TYPE_MODIFICATION &&
    (
        typeof requestedLandType !== "string" ||
        !requestedLandType.trim()
    )
    ) {
    fail("Requested land type is required.");
    }

    const requester =
        getIdentityByUserId(requesterId);

    if (!requester) {
        fail(
            "Requester account not found.",
            404
        );
    }

    if (requester.role !== "CITIZEN") {
        fail(
            "Only citizens can create land transaction requests.",
            403
        );
    }

    if (requester.status !== "ACTIVE") {
        fail(
            "Requester account is not active.",
            403
        );
    }

    if (!requester.walletAddress) {
        fail(
            "Requester wallet is not registered.",
            409
        );
    }

    const land =
        getLandById(landId);

    if (!land) {
        fail(
            "Land record not found.",
            404
        );
    }

    if (land.currentOwnerId !== requesterId) {
        fail(
            "Requester is not the current owner of this land.",
            403
        );
    }

    if (land.status !== "ALLOCATED") {
        fail(
            `Land cannot be modified from status ${land.status}.`,
            409
        );
    }

    const existing = db.prepare(`
        SELECT request_id
        FROM land_requests
        WHERE land_id = ?

        AND status IN (
            'DRAFT',
            'PENDING_BUYER_ACCEPTANCE',
            'PENDING_AUTHORITY_REVIEW',
            'APPROVED'
        )

        LIMIT 1
    `).get(landId);

    if (existing) {
        fail(
            `A request (${existing.request_id}) is already pending for this land.`,
            409
        );
    }

    let buyer = null;

    if (
        requestType ===
        REQUEST_TYPES.OWNERSHIP_TRANSFER
    ) {

        if (!buyerId) {
            fail(
                "Buyer ID is required for ownership transfer."
            );
        }

        buyer =
            getIdentityByUserId(buyerId);

        if (!buyer) {
            fail(
                "Buyer account not found.",
                404
            );
        }

        if (buyer.role !== "CITIZEN") {
            fail(
                "Buyer must be a citizen.",
                403
            );
        }

        if (buyer.status !== "ACTIVE") {
            fail(
                "Buyer account is not active.",
                403
            );
        }

        if (!buyer.walletAddress) {
            fail(
                "Buyer wallet is not registered.",
                409
            );
        }

        if (buyerId === requesterId) {
            fail(
                "Buyer must be different from the current owner."
            );
        }
    }

    const requestId =
        generateRequestId();

    const createdAt =
        now();

    let blockchainResult;

    if (
        requestType ===
        REQUEST_TYPES.OWNERSHIP_TRANSFER
    ) {

        blockchainResult =
            await proposeTransferOnBlockchain(
                requester.walletAddress,
                requestId,
                landId,
                buyer.walletAddress,
                reason || ""
            );

    } else {

        const updateType =
            getUpdateType(requestType);
        if (
    requestType ===
        REQUEST_TYPES.LAND_TYPE_MODIFICATION ||
    requestType ===
        REQUEST_TYPES.OTHER_MODIFICATION
) {
    fail(
        "This modification type is declared in the smart contract but is not implemented by approveLandUpdate(). It cannot be submitted until the Solidity contract is updated and redeployed.",
        400
    );
}
        blockchainResult =
            await proposeLandUpdateOnBlockchain(
                requester.walletAddress,
                requestId,
                landId,
                updateType,
                requestedArea || 0,
                requestedAreaUnit || "",
                requestedLandUse || "",
                requestedLandType || "",
                reason || requestedDetails || ""
            );
    }

    const initialStatus =
        requestType ===
        REQUEST_TYPES.OWNERSHIP_TRANSFER

            ? REQUEST_STATUS.PENDING_BUYER_ACCEPTANCE

            : REQUEST_STATUS.PENDING_AUTHORITY_REVIEW;


    const transaction =
        db.transaction(() => {

            db.prepare(`
                INSERT INTO land_requests (

                    request_id,
                    land_id,
                    request_type,

                    requester_id,
                    seller_id,
                    buyer_id,

                    reason,
                    agreed_amount,

                    current_area,
                    requested_area,

                    current_area_unit,
                    requested_area_unit,

                    current_land_use,
                    requested_land_use,

                    current_land_type,
                    requested_land_type,

                    requested_details,

                    status,

                    proposed_at,
                    created_at,
                    updated_at

                )

                VALUES (

                    ?, ?, ?,
                    ?, ?, ?,

                    ?, ?,

                    ?, ?,

                    ?, ?,

                    ?, ?,

                    ?, ?,

                    ?,

                    ?,

                    ?, ?, ?

                )
            `).run(

                requestId,
                landId,
                requestType,

                requesterId,
                requesterId,
                buyerId,

                reason,
                agreedAmount,

                land.parcelArea,
                requestedArea,

                land.areaUnit,
                requestedAreaUnit,

                land.landUseType,
                requestedLandUse,

                land.landType,
                requestedLandType,

                requestedDetails,

                initialStatus,

                createdAt,
                createdAt,
                createdAt
            );


            db.prepare(`
                UPDATE lands

                SET
                    status = ?,
                    updated_at = ?

                WHERE land_id = ?
            `).run(

                requestType ===
                REQUEST_TYPES.OWNERSHIP_TRANSFER

                    ? "TRANSFER_PENDING"

                    : "UPDATE_PENDING",

                createdAt,
                landId
            );
        });


    transaction();


    let preliminaryDocument = null;

    try {

        preliminaryDocument =
            await createPreliminaryDocument({

                requestId,

                documentType:
                    requestType ===
                    REQUEST_TYPES.OWNERSHIP_TRANSFER

                        ? "PRELIMINARY_TRANSFER_AGREEMENT"

                        : "PRELIMINARY_LAND_MODIFICATION",

                landId,

                requesterId,

                sellerId:
                    requesterId,

                buyerId

            });

    } catch (error) {

        console.error(
            "Preliminary document generation failed:",
            error.message
        );

        preliminaryDocument = {
            status: "FAILED",
            error: error.message
        };
    }


    createAuditSafely({

        entityType:
            "LAND_REQUEST",

        entityId:
            requestId,

        action:
            "REQUEST_CREATED",

        performedBy:
            requesterId,

        details: {

            landId,

            requestType,

            buyerId,

            reason,

            blockchainTransaction:
                blockchainResult.transactionHash
        }
    });


    return {

        requestId,

        landId,

        requestType,

        status:
            initialStatus,

        preliminaryDocument,

        blockchain: {

            transactionHash:
                blockchainResult.transactionHash
        }
    };
}


// =========================================================
// ACCEPT REQUEST
// =========================================================

async function acceptRequest(payload) {

    const {
        requestId,
        buyerId
    } = payload;

    if (!requestId) {
        fail("Request ID is required.");
    }

    if (!buyerId) {
        fail("Buyer ID is required.");
    }

    const request =
        getRequestById(requestId);

    if (!request) {
        fail(
            "Land request not found.",
            404
        );
    }

    if (
        request.requestType !==
        REQUEST_TYPES.OWNERSHIP_TRANSFER
    ) {
        fail(
            "Only ownership transfers require buyer acceptance.",
            409
        );
    }

    if (
        request.status !==
        REQUEST_STATUS.PENDING_BUYER_ACCEPTANCE
    ) {
        fail(
            `Request cannot be accepted from status ${request.status}.`,
            409
        );
    }

    if (
        request.buyerId !== buyerId
    ) {
        fail(
            "Only the registered buyer can accept this request.",
            403
        );
    }

    const buyer =
        getIdentityByUserId(buyerId);
    
    if (
    !buyer ||
    buyer.role !== "CITIZEN" ||
    buyer.status !== "ACTIVE" ||
    !buyer.walletAddress
    ) {
    fail(
        "An active citizen account with a registered wallet is required.",
        403
    );
    }    
    

    const blockchainResult =
        await acceptTransferOnBlockchain(
            buyer.walletAddress,
            requestId
        );

    const acceptedAt =
        now();

    db.prepare(`
        UPDATE land_requests

        SET
            status = ?,
            updated_at = ?

        WHERE request_id = ?
    `).run(

        REQUEST_STATUS.PENDING_AUTHORITY_REVIEW,

        acceptedAt,

        requestId
    );


    createAuditSafely({

        entityType:
            "LAND_REQUEST",

        entityId:
            requestId,

        action:
            "REQUEST_ACCEPTED",

        performedBy:
            buyerId,

        details: {

            landId:
                request.landId,

            blockchainTransaction:
                blockchainResult.transactionHash
        }
    });


    return {

        requestId,

        status:
            REQUEST_STATUS.PENDING_AUTHORITY_REVIEW,

        blockchain: {

            transactionHash:
                blockchainResult.transactionHash
        }
    };
}


// =========================================================
// REVIEW REQUEST
// =========================================================

async function reviewRequest(payload = {}) {
    const {
        requestId,
        officerId,
        reviewNotes = ""
    } = payload;

    if (!requestId) fail("Request ID is required.");
    if (!officerId) fail("Officer ID is required.");

    const request = getRequestById(requestId);

    if (!request) {
        fail("Land request not found.", 404);
    }

    if (request.status !== REQUEST_STATUS.PENDING_AUTHORITY_REVIEW) {
        fail(
            `Request cannot be reviewed from status ${request.status}.`,
            409
        );
    }

    const officer = getIdentityByUserId(officerId);

    if (!officer) fail("Officer not found.", 404);

    if (
        officer.role !== "LAND_ADMIN_OFFICER" ||
        officer.status !== "ACTIVE" ||
        !officer.walletAddress
    ) {
        fail(
            "An active Land Administration Officer with a registered wallet is required.",
            403
        );
    }

    // A pending request cannot be validated while any citizen party is inactive.
    if (request.requestType === REQUEST_TYPES.OWNERSHIP_TRANSFER) {
        requireActiveCitizen(request.sellerId, "Seller");
        requireActiveCitizen(request.buyerId, "Buyer");
    } else {
        requireActiveCitizen(request.requesterId, "Requester");
    }

    const land = getLandById(request.landId);

    if (!land) {
        fail("Land record not found.", 404);
    }

    if (officer.regionId !== land.regionId) {
        fail(
            "Officer is not authorized for this land region.",
            403
        );
    }

    let blockchainLand;
    let blockchainRequest;

    try {
        blockchainLand = await getBlockchainLand(request.landId);

        if (request.requestType === REQUEST_TYPES.OWNERSHIP_TRANSFER) {
            blockchainRequest = await getBlockchainTransfer(requestId);
        } else {
            blockchainRequest = await getBlockchainLandUpdate(requestId);
        }
    } catch (error) {
        fail(
            `Blockchain verification failed: ${error.message}`,
            502
        );
    }

    if (!blockchainLand || !blockchainRequest) {
        fail(
            "Matching blockchain records could not be found.",
            409
        );
    }

    const mismatches = [];

    // Convert a database area to an exact uint256-compatible integer.
    // The Solidity contract stores these fields as uint256.
    function toAreaBigInt(value, fieldName) {
        const number = Number(value);

        if (
            value === null ||
            value === undefined ||
            String(value).trim() === "" ||
            !Number.isSafeInteger(number) ||
            number < 0
        ) {
            mismatches.push(
                `${fieldName} is not a valid non-negative safe integer.`
            );
            return null;
        }

        return BigInt(number);
    }

    // -----------------------------------------------------
    // VERIFY LAND RECORD
    // -----------------------------------------------------

    // getLand:
    // [0] landId, [1] surveyNumber, [2] parcelArea,
    // [3] areaUnit, [4] location, [5] landUseType,
    // [6] zone, [7] regionId, [8] currentOwner,
    // [9] status, [10] exists.

    if (blockchainLand[10] !== true) {
        mismatches.push("Blockchain land record does not exist.");
    }

    if (String(blockchainLand[0]) !== String(land.landId)) {
        mismatches.push("Land ID mismatch.");
    }

    if (String(blockchainLand[1]) !== String(land.surveyNumber)) {
        mismatches.push("Survey number mismatch.");
    }

    

    const databaseArea = toAreaBigInt(
        land.parcelArea,
        "Database parcel area"
    );

    if (
        databaseArea !== null &&
        BigInt(blockchainLand[2]) !== databaseArea
    ) {
        mismatches.push("Parcel area mismatch.");
    }

    if (String(blockchainLand[3]) !== String(land.areaUnit)) {
        mismatches.push("Area unit mismatch.");
    }

    if (String(blockchainLand[4]) !== String(land.location)) {
        mismatches.push("Location mismatch.");
    }

    if (String(blockchainLand[5]) !== String(land.landUseType || "")) {
        mismatches.push("Land-use mismatch.");
    }

    if (String(blockchainLand[6]) !== String(land.zone || "")) {
        mismatches.push("Zone mismatch.");
    }

    if (String(blockchainLand[7]) !== String(land.regionId)) {
        mismatches.push("Region mismatch.");
    }

    // -----------------------------------------------------
// VERIFY REQUEST AGAINST SOLIDITY STRUCTURES
// -----------------------------------------------------

if (
    request.requestType ===
    REQUEST_TYPES.OWNERSHIP_TRANSFER
) {
    // TransferProposal:
    // [0] transferId
    // [1] landId
    // [2] seller
    // [3] buyer
    // [4] status
    // [5] reason
    // [6] exists

    if (blockchainRequest[6] !== true) {
        mismatches.push(
            "Blockchain transfer does not exist."
        );
    }

    if (
        String(blockchainRequest[0]) !==
        String(requestId)
    ) {
        mismatches.push("Transfer ID mismatch.");
    }

    if (
        String(blockchainRequest[1]) !==
        String(request.landId)
    ) {
        mismatches.push("Transfer land ID mismatch.");
    }

    // Solidity TransferStatus:
    // NONE = 0
    // PENDING_BUYER_ACCEPTANCE = 1
    // PENDING_AUTHORITY_REVIEW = 2
    // COMPLETED = 3
    // REJECTED = 4

    if (Number(blockchainRequest[4]) !== 2) {
        mismatches.push(
            "Blockchain transfer is not pending authority review."
        );
    }

    const seller =
        getIdentityByUserId(request.sellerId);

    const buyer =
        getIdentityByUserId(request.buyerId);

    if (
        !seller ||
        !buyer ||
        !seller.walletAddress ||
        !buyer.walletAddress
    ) {
        mismatches.push(
            "Seller or buyer identity or wallet is missing."
        );
    } else {
        if (
            String(blockchainRequest[2]).toLowerCase() !==
            String(seller.walletAddress).toLowerCase()
        ) {
            mismatches.push(
                "Transfer seller wallet mismatch."
            );
        }

        if (
            String(blockchainRequest[3]).toLowerCase() !==
            String(buyer.walletAddress).toLowerCase()
        ) {
            mismatches.push(
                "Transfer buyer wallet mismatch."
            );
        }

        if (
            String(blockchainLand[8]).toLowerCase() !==
            String(seller.walletAddress).toLowerCase()
        ) {
            mismatches.push(
                "Current blockchain owner does not match the transfer seller."
            );
        }
    }

    if (
        String(blockchainRequest[5]) !==
        String(request.reason || "")
    ) {
        mismatches.push(
            "Transfer reason mismatch."
        );
    }

    // LandStatus.TRANSFER_PENDING = 3
    if (Number(blockchainLand[9]) !== 3) {
        mismatches.push(
            "Blockchain land is not in TRANSFER_PENDING status."
        );
    }

} else {
    // LandUpdateRequest:
    // [0] requestId
    // [1] landId
    // [2] requester
    // [3] updateType
    // [4] currentArea
    // [5] requestedArea
    // [6] currentAreaUnit
    // [7] requestedAreaUnit
    // [8] currentLandUse
    // [9] requestedLandUse
    // [10] currentLandType
    // [11] requestedLandType
    // [12] reason
    // [13] status
    // [14] exists

    if (blockchainRequest[14] !== true) {
        mismatches.push(
            "Blockchain land-update request does not exist."
        );
    }

    if (
        String(blockchainRequest[0]) !==
        String(requestId)
    ) {
        mismatches.push("Update request ID mismatch.");
    }

    if (
        String(blockchainRequest[1]) !==
        String(request.landId)
    ) {
        mismatches.push("Update land ID mismatch.");
    }

    const requester =
        getIdentityByUserId(request.requesterId);

    if (
        !requester ||
        !requester.walletAddress ||
        String(blockchainRequest[2]).toLowerCase() !==
        String(requester.walletAddress).toLowerCase()
    ) {
        mismatches.push(
            "Update requester wallet mismatch."
        );
    }

    if (
        !requester ||
        land.currentOwnerId !== request.requesterId
    ) {
        mismatches.push(
            "Database land owner does not match the request owner."
        );
    } else if (
        String(blockchainLand[8]).toLowerCase() !==
        String(requester.walletAddress).toLowerCase()
    ) {
        mismatches.push(
            "Blockchain land owner does not match the request owner."
        );
    }

    const expectedUpdateType =
        getUpdateType(request.requestType);

    if (
        expectedUpdateType === null ||
        Number(blockchainRequest[3]) !== expectedUpdateType
    ) {
        mismatches.push(
            "Blockchain update type does not match the request type."
        );
    }

    // Solidity UpdateStatus:
    // NONE = 0
    // PENDING_AUTHORITY_REVIEW = 1
    // APPROVED = 2
    // REJECTED = 3

    if (Number(blockchainRequest[13]) !== 1) {
        mismatches.push(
            "Blockchain land-update request is not pending authority review."
        );
    }

    // All update types store the current area and unit.
    const currentArea = toAreaBigInt(
        request.currentArea,
        "Current request area"
    );

    if (
        currentArea !== null &&
        BigInt(blockchainRequest[4]) !== currentArea
    ) {
        mismatches.push("Current area mismatch.");
    }

    if (
        String(blockchainRequest[6]) !==
        String(request.currentAreaUnit || "")
    ) {
        mismatches.push("Current area unit mismatch.");
    }

    // Compare only the requested fields relevant to this subtype.
    if (
        request.requestType ===
        REQUEST_TYPES.AREA_MODIFICATION
    ) {
        const requestedArea = toAreaBigInt(
            request.requestedArea,
            "Requested area"
        );

        if (
            requestedArea !== null &&
            BigInt(blockchainRequest[5]) !== requestedArea
        ) {
            mismatches.push("Requested area mismatch.");
        }

        if (
            String(blockchainRequest[7]) !==
            String(request.requestedAreaUnit || "")
        ) {
            mismatches.push(
                "Requested area unit mismatch."
            );
        }
    }

    if (
        request.requestType ===
        REQUEST_TYPES.LAND_USE_MODIFICATION
    ) {
        if (
            String(blockchainRequest[8]) !==
            String(request.currentLandUse || "")
        ) {
            mismatches.push("Current land-use mismatch.");
        }

        if (
            String(blockchainRequest[9]) !==
            String(request.requestedLandUse || "")
        ) {
            mismatches.push("Requested land-use mismatch.");
        }
    }

    // The contract records requestedLandType but does not
    // store a current landType in the Land structure.
    // Do not claim a current landType comparison here.

    if (
        String(blockchainRequest[12]) !==
        String(request.reason || "")
    ) {
        mismatches.push("Update reason mismatch.");
    }

    // LandStatus.UPDATE_PENDING = 4
    if (Number(blockchainLand[9]) !== 4) {
        mismatches.push(
            "Blockchain land is not in UPDATE_PENDING status."
        );
    }
}

    // -----------------------------------------------------
    // SAVE VALIDATION RESULT
    // -----------------------------------------------------

    const reviewedAt = now();

    if (mismatches.length > 0) {
        const message = mismatches.join(" ");

        db.prepare(`
            UPDATE land_requests
            SET
                validation_result = ?,
                validation_message = ?,
                reviewed_by = ?,
                review_notes = ?,
                reviewed_at = ?,
                updated_at = ?
            WHERE request_id = ?
        `).run(
            "FAILED",
            message,
            officerId,
            reviewNotes,
            reviewedAt,
            reviewedAt,
            requestId
        );

        fail(
            `Request validation failed: ${message}`,
            409
        );
    }

    const validationMessage =
        "Database and blockchain records passed the available field checks.";

    db.prepare(`
        UPDATE land_requests
        SET
            validation_result = ?,
            validation_message = ?,
            reviewed_by = ?,
            review_notes = ?,
            validated_at = ?,
            reviewed_at = ?,
            updated_at = ?
        WHERE request_id = ?
    `).run(
        "VALIDATED",
        validationMessage,
        officerId,
        reviewNotes,
        reviewedAt,
        reviewedAt,
        reviewedAt,
        requestId
    );

    createAuditSafely({
        entityType: "LAND_REQUEST",
        entityId: requestId,
        action: "REQUEST_REVIEWED",
        performedBy: officerId,
        details: {
            landId: request.landId,
            regionId: land.regionId,
            validation: "VALIDATED"
        }
    });

    return {
        requestId,
        status: request.status,
        validationResult: "VALIDATED",
        validationMessage
    };
}
// =========================================================
// APPROVE REQUEST
// =========================================================

async function approveRequest(payload) {

    const {
        requestId,
        officerId,
        reviewNotes = ""
    } = payload;


    if (!requestId) {
        fail("Request ID is required.");
    }

    if (!officerId) {
        fail("Officer ID is required.");
    }


    const request =
        getRequestById(requestId);

    if (!request) {
        fail(
            "Land request not found.",
            404
        );
    }


    if (
        request.status !==
        REQUEST_STATUS.PENDING_AUTHORITY_REVIEW
    ) {
        fail(
            `Request cannot be approved from status ${request.status}.`,
            409
        );
    }


    const officer =
        getIdentityByUserId(officerId);

    if (!officer) {
        fail(
            "Officer not found.",
            404
        );
    }


    if (
    officer.role !== "LAND_ADMIN_OFFICER" ||
    officer.status !== "ACTIVE" ||
    !officer.walletAddress
    ) {
    fail(
        "An active Land Administration Officer with a registered wallet is required.",
        403
    );
    }


    // Re-check immediately before approval: deactivation may have happened
    // after the officer's earlier review. No on-chain approval may proceed.
    if (request.requestType === REQUEST_TYPES.OWNERSHIP_TRANSFER) {
        requireActiveCitizen(request.sellerId, "Seller");
        requireActiveCitizen(request.buyerId, "Buyer");
    } else {
        requireActiveCitizen(request.requesterId, "Requester");
    }

    const land =
        getLandById(request.landId);

    if (!land) {
        fail(
            "Land record not found.",
            404
        );
    }


    if (
        officer.regionId !==
        land.regionId
    ) {
        fail(
            "Officer is not authorized for this land region.",
            403
        );
    }


    if (
        request.validationResult !==
        "VALIDATED"
    ) {
        fail(
            "Request must be validated before approval.",
            409
        );
    }

    if (
    request.requestType === REQUEST_TYPES.LAND_TYPE_MODIFICATION ||
    request.requestType === REQUEST_TYPES.OTHER_MODIFICATION
) {
    fail(
        "This update type is not implemented by the deployed smart contract. Approval is blocked.",
        409
    );
}


    // -----------------------------------------------------
    // BLOCKCHAIN APPROVAL
    // -----------------------------------------------------

    let blockchainResult;
let blockchainTransfer = null;
let blockchainUpdate = null;

if (request.requestType === REQUEST_TYPES.OWNERSHIP_TRANSFER) {
    blockchainTransfer = await getBlockchainTransfer(requestId);

    if (
        !blockchainTransfer ||
        blockchainTransfer[6] !== true ||
        String(blockchainTransfer[0]) !== String(requestId) ||
        String(blockchainTransfer[1]) !== String(request.landId)
    ) {
        fail("Blockchain transfer record does not match the database request.", 409);
    }

    if (Number(blockchainTransfer[4]) === 3) {
        blockchainResult = {
            transactionHash: "ALREADY_COMPLETED_ON_BLOCKCHAIN",
            recovered: true
        };
    } else if (Number(blockchainTransfer[4]) === 2) {
        blockchainResult = await approveTransferOnBlockchain(
            officer.walletAddress,
            requestId
        );
    } else {
        fail("Blockchain transfer is not awaiting authority approval.", 409);
    }
} else {
    blockchainUpdate = await getBlockchainLandUpdate(requestId);

    if (
        !blockchainUpdate ||
        blockchainUpdate[14] !== true ||
        String(blockchainUpdate[0]) !== String(requestId) ||
        String(blockchainUpdate[1]) !== String(request.landId)
    ) {
        fail("Blockchain update record does not match the database request.", 409);
    }

    if (Number(blockchainUpdate[13]) === 2) {
        blockchainResult = {
            transactionHash: "ALREADY_APPROVED_ON_BLOCKCHAIN",
            recovered: true
        };
    } else if (Number(blockchainUpdate[13]) === 1) {
        blockchainResult = await approveLandUpdateOnBlockchain(
            officer.walletAddress,
            requestId
        );
    } else {
        fail("Blockchain update is not awaiting authority approval.", 409);
    }
}


    const approvedAt =
        now();
    const verifiedLand = await getBlockchainLand(request.landId);

if (
    !verifiedLand ||
    verifiedLand[10] !== true ||
    String(verifiedLand[0]) !== String(request.landId) ||
    Number(verifiedLand[9]) !== 2
) {
    fail("Approved land state could not be verified on the blockchain.", 409);
}

if (request.requestType === REQUEST_TYPES.OWNERSHIP_TRANSFER) {
    const buyer = getIdentityByUserId(request.buyerId);

    if (
        !buyer ||
        !buyer.walletAddress ||
        String(verifiedLand[8]).toLowerCase() !==
            buyer.walletAddress.toLowerCase()
    ) {
        fail("Blockchain owner does not match the registered buyer.", 409);
    }
} else {
    const requester = getIdentityByUserId(request.requesterId);

    if (
        !requester ||
        !requester.walletAddress ||
        String(verifiedLand[8]).toLowerCase() !==
            requester.walletAddress.toLowerCase()
    ) {
        fail("Blockchain owner changed unexpectedly during the update.", 409);
    }

    if (
        request.requestType === REQUEST_TYPES.AREA_MODIFICATION &&
        (
            BigInt(verifiedLand[2]) !== BigInt(request.requestedArea) ||
            (
                request.requestedAreaUnit &&
                String(verifiedLand[3]) !== String(request.requestedAreaUnit)
            )
        )
    ) {
        fail("Approved area does not match the requested area on the blockchain.", 409);
    }

    if (
        request.requestType === REQUEST_TYPES.LAND_USE_MODIFICATION &&
        String(verifiedLand[5]) !== String(request.requestedLandUse)
    ) {
        fail("Approved land use does not match the requested value on the blockchain.", 409);
    }
}
    const previousOwnerId =
        land.currentOwnerId;


    // =====================================================
    // DATABASE TRANSACTION
    // =====================================================

    const transaction =
        db.transaction(() => {


            // ---------------------------------------------
            // UPDATE LAND
            // ---------------------------------------------

            if (
                request.requestType ===
                REQUEST_TYPES.OWNERSHIP_TRANSFER
            ) {

                db.prepare(`
                    UPDATE lands

                    SET

                        current_owner_id = ?,

                        owner_type = ?,

                        ownership_status = ?,

                        status = ?,

                        updated_at = ?

                    WHERE land_id = ?
                `).run(

                    request.buyerId,

                    "CITIZEN",

                    "CITIZEN_OWNED",

                    "ALLOCATED",

                    approvedAt,

                    request.landId
                );


            

            } else if (
                request.requestType ===
                REQUEST_TYPES.LAND_USE_MODIFICATION
            ) {

                db.prepare(`
                    UPDATE lands

                    SET

                        land_use_type = ?,

                        status = ?,

                        updated_at = ?

                    WHERE land_id = ?
                `).run(

                    request.requestedLandUse,

                    "ALLOCATED",

                    approvedAt,

                    request.landId
                );

            } else {
                fail(
                    "Unsupported land modification type. Database update was blocked.",
                    409
                );
            }

            // ---------------------------------------------
            // UPDATE REQUEST
            // ---------------------------------------------

            db.prepare(`
                UPDATE land_requests

                SET

                    status = ?,

                    reviewed_by = ?,

                    review_notes = ?,

                    approved_at = ?,

                    completed_at = ?,

                    updated_at = ?

                WHERE request_id = ?
            `).run(

                REQUEST_STATUS.COMPLETED,

                officerId,

                reviewNotes,

                approvedAt,

                approvedAt,

                approvedAt,

                requestId
            );


            // =================================================
            // LAND EVENT
            //
            // IMPORTANT:
            // 16 COLUMNS
            // 16 PLACEHOLDERS
            // 16 VALUES
            // =================================================

            db.prepare(`
                INSERT INTO land_events (

                    land_id,

                    request_id,

                    event_type,

                    previous_owner_id,

                    new_owner_id,

                    previous_area,

                    new_area,

                    previous_land_use,

                    new_land_use,

                    previous_land_type,

                    new_land_type,

                    reason,

                    performed_by,

                    blockchain_reference,

                    description,

                    created_at

                )

                VALUES (

                    ?, ?, ?, ?,

                    ?, ?, ?, ?,

                    ?, ?, ?, ?,

                    ?, ?, ?, ?

                )
            `).run(

                request.landId,

                requestId,

                request.requestType,

                previousOwnerId,

                request.buyerId ||
                    previousOwnerId,

                land.parcelArea,

                request.requestedArea ||
                    land.parcelArea,

                land.landUseType,

                request.requestedLandUse ||
                    land.landUseType,

                land.landType,

                request.requestedLandType ||
                    land.landType,

                request.reason,

                officerId,

                blockchainResult.transactionHash,

                `Land ${request.requestType} completed successfully.`,

                approvedAt
            );
        });


    transaction();


    // =====================================================
    // FINAL DOCUMENT
    // =====================================================

    let documentType =
        "LAND_MODIFICATION_RECORD";


    if (
        request.requestType ===
        REQUEST_TYPES.OWNERSHIP_TRANSFER
    ) {

        documentType =
            "LAND_TRANSFER_RECORD";

    } else if (
        request.requestType ===
        REQUEST_TYPES.AREA_MODIFICATION
    ) {

        documentType =
            "LAND_AREA_MODIFICATION_RECORD";

    } else if (
        request.requestType ===
        REQUEST_TYPES.LAND_USE_MODIFICATION
    ) {

        documentType =
            "LAND_USE_MODIFICATION_RECORD";}




        // =====================================================
    // FINAL DOCUMENT
    // =====================================================

    let finalDocument;

    try {

        finalDocument =
            await createDocument({

                documentType,

                landId:
                    request.landId,

                requestId,

                transactionId:
                    requestId,

                citizenId:
                    request.buyerId ||
                    request.requesterId ||
                    previousOwnerId,

                sellerId:
                    request.sellerId,

                officerId,

                officerWallet:
                    officer.walletAddress,

                createdBy:
                    officerId
            });

    } catch (error) {

        console.error(
            "FINAL DOCUMENT GENERATION FAILED:",
            error.stack ||
            error.message
        );

        /*
         * IMPORTANT:
         *
         * Blockchain + SQLite state has already been
         * completed at this point.
         *
         * Therefore DO NOT pretend the whole operation
         * failed and DO NOT run the blockchain approval again.
         *
         * Return an explicit document-pending state so
         * the problem is visible to the operator.
         */

        return {

            requestId,

            landId:
                request.landId,

            requestType:
                request.requestType,

            status:
                REQUEST_STATUS.COMPLETED,

            documentStatus:
                "FAILED",

            documentError:
                error.message,

            blockchain: {

                transactionHash:
                    blockchainResult.transactionHash,

                recovered:
                    blockchainResult.recovered ||
                    false
            },

            warning:
                "Land transaction completed on blockchain and database, but the final document could not be generated."
        };
    }

        // =====================================================
    // UPDATE PRELIMINARY DOCUMENT
    // =====================================================

    let preliminaryDocument = null;
    let preliminaryDocumentError = null;

    if (request.preliminaryDocumentId) {
        try {
            preliminaryDocument =
                await updatePreliminaryDocumentStatus(
                    request.preliminaryDocumentId,
                    "APPROVED",
                    officerId
                );
        } catch (error) {
            preliminaryDocumentError = error.message;

            console.error(
                "Preliminary document approval update failed:",
                error.stack || error.message
            );
        }
    }


    createAuditSafely({

        entityType:
            "LAND_REQUEST",

        entityId:
            requestId,

        action:
            "REQUEST_APPROVED",

        performedBy:
            officerId,

        details: {

            landId:
                request.landId,

            requestType:
                request.requestType,

            previousOwner:
                previousOwnerId,

            newOwner:
                request.buyerId ||
                previousOwnerId,

            blockchainTransaction:
                blockchainResult.transactionHash
        }
    });


    return {

        requestId,

        landId:
            request.landId,

        requestType:
            request.requestType,

        status:
            REQUEST_STATUS.COMPLETED,

        previousOwner:
            previousOwnerId,

        newOwner:
            request.buyerId ||
            previousOwnerId,

        blockchain: {

            transactionHash:
                blockchainResult.transactionHash,

            recovered:
                blockchainResult.recovered ||
                false
        },

        document:
            finalDocument,
            preliminaryDocument,
            preliminaryDocumentError
    };
}

// =====================================================
// RECOVER MISSING FINAL DOCUMENT
// =====================================================

async function recoverFinalDocument(payload) {
    const {
        requestId,
        officerId
    } = payload;

    if (!requestId) {
        fail("Request ID is required.");
    }

    if (!officerId) {
        fail("Officer ID is required.");
    }

    const request =
        getRequestById(requestId);

    if (!request) {
        fail("Land request not found.", 404);
    }

    if (
        request.status !==
        REQUEST_STATUS.COMPLETED
    ) {
        fail(
            "Final document recovery is allowed only after the land request is completed.",
            409
        );
    }

    const officer =
        getIdentityByUserId(officerId);

    if (
        !officer ||
        officer.role !== "LAND_ADMIN_OFFICER" ||
        officer.status !== "ACTIVE" ||
        !officer.walletAddress
    ) {
        fail(
            "An active Land Administration Officer with a registered wallet is required.",
            403
        );
    }

    const land =
        getLandById(request.landId);

    if (!land) {
        fail("Land record not found.", 404);
    }

    if (
        officer.regionId !==
        land.regionId
    ) {
        fail(
            "Officer is not authorized for this land region.",
            403
        );
    }

    // -------------------------------------------------
    // PREVENT DUPLICATE FINAL DOCUMENTS
    // -------------------------------------------------

    const existingDocuments =
        getDocumentsByRequest(requestId);

    const existingFinalDocument =
        existingDocuments.find(document =>
            !String(document.documentType || "")
                .toUpperCase()
                .includes("PRELIMINARY")
        );

    if (existingFinalDocument) {
        return {
            requestId,
            landId: request.landId,
            status: REQUEST_STATUS.COMPLETED,
            documentStatus: "ALREADY_EXISTS",
            document: existingFinalDocument
        };
    }

    // -------------------------------------------------
    // VERIFY COMPLETED BLOCKCHAIN LAND
    // -------------------------------------------------

    const blockchainLand =
        await getBlockchainLand(request.landId);

    if (
        !blockchainLand ||
        blockchainLand[10] !== true ||
        String(blockchainLand[0]) !==
            String(request.landId) ||
        Number(blockchainLand[9]) !== 2
    ) {
        fail(
            "The completed blockchain land record could not be verified.",
            409
        );
    }

    let expectedOwnerId;

    let documentType;

    // -------------------------------------------------
    // VERIFY THE COMPLETED OPERATION
    // -------------------------------------------------

    if (
        request.requestType ===
        REQUEST_TYPES.OWNERSHIP_TRANSFER
    ) {
        const blockchainTransfer =
            await getBlockchainTransfer(requestId);

        if (
            !blockchainTransfer ||
            blockchainTransfer[6] !== true ||
            String(blockchainTransfer[0]) !==
                String(requestId) ||
            String(blockchainTransfer[1]) !==
                String(request.landId) ||
            Number(blockchainTransfer[4]) !== 3
        ) {
            fail(
                "The blockchain transfer is not confirmed as completed.",
                409
            );
        }

        expectedOwnerId =
            request.buyerId;

        documentType =
            "LAND_TRANSFER_RECORD";

    } else {
        const blockchainUpdate =
            await getBlockchainLandUpdate(requestId);

        if (
            !blockchainUpdate ||
            blockchainUpdate[14] !== true ||
            String(blockchainUpdate[0]) !==
                String(requestId) ||
            String(blockchainUpdate[1]) !==
                String(request.landId) ||
            Number(blockchainUpdate[13]) !== 2
        ) {
            fail(
                "The blockchain land update is not confirmed as approved.",
                409
            );
        }

        expectedOwnerId =
            request.requesterId;

        if (
            request.requestType ===
            REQUEST_TYPES.AREA_MODIFICATION
        ) {
            documentType =
                "LAND_AREA_MODIFICATION_RECORD";

            if (
                BigInt(blockchainLand[2]) !==
                BigInt(request.requestedArea)
            ) {
                fail(
                    "The completed blockchain area does not match the request.",
                    409
                );
            }

            if (
                request.requestedAreaUnit &&
                String(blockchainLand[3]) !==
                    String(request.requestedAreaUnit)
            ) {
                fail(
                    "The completed blockchain area unit does not match the request.",
                    409
                );
            }

        } else if (
            request.requestType ===
            REQUEST_TYPES.LAND_USE_MODIFICATION
        ) {
            documentType =
                "LAND_USE_MODIFICATION_RECORD";

            if (
                String(blockchainLand[5]) !==
                String(request.requestedLandUse)
            ) {
                fail(
                    "The completed blockchain land use does not match the request.",
                    409
                );
            }

        } else {
            fail(
                "This request type does not have a supported final-document template.",
                409
            );
        }
    }

    // -------------------------------------------------
    // VERIFY CURRENT OWNER
    // -------------------------------------------------

    const expectedOwner =
        getIdentityByUserId(expectedOwnerId);

    if (
        !expectedOwner ||
        !expectedOwner.walletAddress ||
        String(blockchainLand[8]).toLowerCase() !==
            expectedOwner.walletAddress.toLowerCase()
    ) {
        fail(
            "The blockchain owner does not match the completed request.",
            409
        );
    }

    // -------------------------------------------------
    // GENERATE ONLY THE MISSING DOCUMENT
    // -------------------------------------------------

    const document =
        await createDocument({
            documentType,
            landId: request.landId,
            requestId,
            transactionId: requestId,
            citizenId: expectedOwnerId,
            sellerId: request.sellerId,
            officerId,
            officerWallet: officer.walletAddress,
            createdBy: officerId
        });

    createAuditSafely({
        entityType: "LAND_REQUEST",
        entityId: requestId,
        action: "FINAL_DOCUMENT_RECOVERED",
        performedBy: officerId,
        details: {
            landId: request.landId,
            documentId: document.documentId,
            documentType,
            blockchainOperationRepeated: false
        }
    });

    return {
        requestId,
        landId: request.landId,
        status: REQUEST_STATUS.COMPLETED,
        documentStatus: "COMPLETED",
        document
    };
}
// =========================================================
// REJECT REQUEST
// =========================================================

async function rejectRequest(payload) {

    const {
        requestId,
        officerId,
        reason
    } = payload;


    if (!requestId) {
        fail("Request ID is required.");
    }

    if (!officerId) {
        fail("Officer ID is required.");
    }

    if (!reason) {
        fail(
            "Rejection reason is required."
        );
    }


    const request =
        getRequestById(requestId);

    if (!request) {
        fail(
            "Land request not found.",
            404
        );
    }

    if (
      request.status !==
      REQUEST_STATUS.PENDING_AUTHORITY_REVIEW
    ) {
     fail(
        `Request cannot be rejected from status ${request.status}.`,
        409
    );
   }


    const officer =
        getIdentityByUserId(officerId);

    if (!officer) {
        fail(
            "Officer not found.",
            404
        );
    }


    if (
    officer.role !== "LAND_ADMIN_OFFICER" ||
    officer.status !== "ACTIVE" ||
    !officer.walletAddress
    ) {
    fail(
        "An active Land Administration Officer with a registered wallet is required.",
        403
    );
    }




    const land =
        getLandById(request.landId);

    if (!land) {
        fail(
            "Land record not found.",
            404
        );
    }


    if (
        officer.regionId !==
        land.regionId
    ) {
        fail(
            "Officer is not authorized for this land region.",
            403
        );
    }


        // -----------------------------------------------------
    // BLOCKCHAIN REJECTION + RETRY RECOVERY
    // -----------------------------------------------------

    let blockchainResult;

    let blockchainLand;
    let blockchainRequest;

    try {
        blockchainLand = await getBlockchainLand(request.landId);

        if (
            request.requestType === REQUEST_TYPES.OWNERSHIP_TRANSFER
        ) {
            blockchainRequest = await getBlockchainTransfer(requestId);
        } else {
            blockchainRequest = await getBlockchainLandUpdate(requestId);
        }
    } catch (error) {
        fail(
            `Blockchain records could not be verified: ${error.message}`,
            502
        );
    }

    if (!blockchainLand || !blockchainRequest) {
        fail("Matching blockchain records could not be found.", 409);
    }

    if (
        blockchainLand[10] !== true ||
        String(blockchainLand[0]) !== String(request.landId)
    ) {
        fail("Blockchain land record does not match the request.", 409);
    }

    if (
        request.requestType === REQUEST_TYPES.OWNERSHIP_TRANSFER
    ) {
        // TransferStatus:
        // PENDING_AUTHORITY_REVIEW = 2
        // REJECTED = 4

        if (
            blockchainRequest[6] !== true ||
            String(blockchainRequest[0]) !== String(requestId) ||
            String(blockchainRequest[1]) !== String(request.landId)
        ) {
            fail("Blockchain transfer does not match the database request.", 409);
        }

        const seller = getIdentityByUserId(request.sellerId);

        if (!seller || !seller.walletAddress) {
            fail("Registered seller wallet could not be found.", 409);
        }

        if (
            String(blockchainRequest[2]).toLowerCase() !==
            seller.walletAddress.toLowerCase()
        ) {
            fail("Blockchain seller does not match the database.", 409);
        }

        if (
            String(blockchainLand[8]).toLowerCase() !==
            seller.walletAddress.toLowerCase()
        ) {
            fail("Blockchain land owner does not match the transfer seller.", 409);
        }

        const transferStatus = Number(blockchainRequest[4]);

        if (transferStatus === 2) {
            blockchainResult = await rejectTransferOnBlockchain(
                officer.walletAddress,
                requestId,
                reason
            );
        } else if (transferStatus === 4) {
            blockchainResult = {
                transactionHash: "ALREADY_REJECTED_ON_BLOCKCHAIN",
                recovered: true
            };
        } else {
            fail(
                `Blockchain transfer cannot be rejected from status ${transferStatus}.`,
                409
            );
        }

        // Re-read after rejection (or during recovery).
        blockchainRequest = await getBlockchainTransfer(requestId);
        blockchainLand = await getBlockchainLand(request.landId);

        if (
            Number(blockchainRequest[4]) !== 4 ||
            blockchainRequest[6] !== true ||
            Number(blockchainLand[9]) !== 2 ||
            String(blockchainLand[8]).toLowerCase() !==
                seller.walletAddress.toLowerCase()
        ) {
            fail("Blockchain transfer rejection could not be verified.", 409);
        }

    } else {
        // UpdateStatus:
        // PENDING_AUTHORITY_REVIEW = 1
        // REJECTED = 3

        if (
            blockchainRequest[14] !== true ||
            String(blockchainRequest[0]) !== String(requestId) ||
            String(blockchainRequest[1]) !== String(request.landId)
        ) {
            fail("Blockchain update request does not match the database.", 409);
        }

        const requester = getIdentityByUserId(request.requesterId);

        if (!requester || !requester.walletAddress) {
            fail("Registered requester wallet could not be found.", 409);
        }

        if (
            String(blockchainRequest[2]).toLowerCase() !==
            requester.walletAddress.toLowerCase()
        ) {
            fail("Blockchain requester does not match the database.", 409);
        }

        if (
            String(blockchainLand[8]).toLowerCase() !==
            requester.walletAddress.toLowerCase()
        ) {
            fail("Blockchain land owner does not match the request owner.", 409);
        }

        const updateStatus = Number(blockchainRequest[13]);

        if (updateStatus === 1) {
            blockchainResult = await rejectLandUpdateOnBlockchain(
                officer.walletAddress,
                requestId,
                reason
            );
        } else if (updateStatus === 3) {
            blockchainResult = {
                transactionHash: "ALREADY_REJECTED_ON_BLOCKCHAIN",
                recovered: true
            };
        } else {
            fail(
                `Blockchain update cannot be rejected from status ${updateStatus}.`,
                409
            );
        }

        // Re-read after rejection (or during recovery).
        blockchainRequest = await getBlockchainLandUpdate(requestId);
        blockchainLand = await getBlockchainLand(request.landId);

        if (
            Number(blockchainRequest[13]) !== 3 ||
            blockchainRequest[14] !== true ||
            Number(blockchainLand[9]) !== 2 ||
            String(blockchainLand[8]).toLowerCase() !==
                requester.walletAddress.toLowerCase()
        ) {
            fail("Blockchain land-update rejection could not be verified.", 409);
        }
    }

    const rejectedAt =
        now();


    const transaction =
        db.transaction(() => {


            db.prepare(`
                UPDATE land_requests

                SET

                    status = ?,

                    validation_result = ?,

                    validation_message = ?,

                    reviewed_by = ?,

                    review_notes = ?,

                    reviewed_at = ?,

                    updated_at = ?

                WHERE request_id = ?
            `).run(

                REQUEST_STATUS.REJECTED,

                "REJECTED",

                reason,

                officerId,

                reason,

                rejectedAt,

                rejectedAt,

                requestId
            );


            db.prepare(`
                UPDATE lands

                SET

                    status = ?,

                    updated_at = ?

                WHERE land_id = ?
            `).run(

                "ALLOCATED",

                rejectedAt,

                request.landId
            );
        });


        transaction();


    // =====================================================
    // UPDATE PRELIMINARY DOCUMENT
    // =====================================================

    let preliminaryDocument = null;
    let preliminaryDocumentError = null;

    if (request.preliminaryDocumentId) {
        try {
            preliminaryDocument =
                await updatePreliminaryDocumentStatus(
                    request.preliminaryDocumentId,
                    "REJECTED",
                    officerId
                );
        } catch (error) {
            preliminaryDocumentError = error.message;

            console.error(
                "Preliminary document rejection update failed:",
                error.stack || error.message
            );
        }
    }


    createAuditSafely({

        entityType:
            "LAND_REQUEST",

        entityId:
            requestId,

        action:
            "REQUEST_REJECTED",

        performedBy:
            officerId,

        details: {

            landId:
                request.landId,

            reason,

            blockchainTransaction:
                blockchainResult.transactionHash
        }
    });


    return {

        requestId,
        preliminaryDocument,
        preliminaryDocumentError,

        status:
            REQUEST_STATUS.REJECTED,

        reason,

        blockchain: {

            transactionHash:
                blockchainResult.transactionHash
        }
    };
}


// =========================================================
// LAND HISTORY
// =========================================================

function getLandHistory(landId) {

    if (!landId) {
        fail("Land ID is required.");
    }


    return db.prepare(`
        SELECT

            event_id AS eventId,

            land_id AS landId,

            request_id AS requestId,

            event_type AS eventType,

            previous_owner_id AS previousOwnerId,

            new_owner_id AS newOwnerId,

            previous_area AS previousArea,

            new_area AS newArea,

            previous_land_use AS previousLandUse,

            new_land_use AS newLandUse,

            previous_land_type AS previousLandType,

            new_land_type AS newLandType,

            reason,

            performed_by AS performedBy,

            document_id AS documentId,

            blockchain_reference AS blockchainReference,

            description,

            created_at AS createdAt

        FROM land_events

        WHERE land_id = ?

        ORDER BY created_at DESC
    `).all(landId);
}


// =========================================================
// RECOVERY
//
// The blockchain transfer is ALREADY COMPLETED.
// We synchronize SQLite with blockchain state.
// =========================================================

async function recoverCompletedTransfer(payload) {

    const {
        requestId,
        officerId
    } = payload;


    if (!requestId) {
        fail("Request ID is required.");
    }

    if (!officerId) {
        fail("Officer ID is required.");
    }


    const request =
        getRequestById(requestId);

    if (!request) {
        fail(
            "Land request not found.",
            404
        );
    }

    if (request.status === REQUEST_STATUS.COMPLETED) {
    fail(
        "This request is already completed in the database. Recovery is not required.",
        409
    );
    }


    if (
        request.requestType !==
        REQUEST_TYPES.OWNERSHIP_TRANSFER
    ) {
        fail(
            "Recovery currently supports ownership transfers only.",
            409
        );
    }


    const officer =
        getIdentityByUserId(officerId);

    if (!officer) {
        fail(
            "Officer not found.",
            404
        );
    }


    if (
        officer.role !==
        "LAND_ADMIN_OFFICER"
    ) {
        fail(
            "Only a Land Administration Officer can recover a completed transfer.",
            403
        );
    }


    const land =
        getLandById(request.landId);

    if (!land) {
        fail(
            "Land record not found.",
            404
        );
    }


    if (
        officer.regionId !==
        land.regionId
    ) {
        fail(
            "Officer is not authorized for this land region.",
            403
        );
    }


    // -----------------------------------------------------
    // READ BLOCKCHAIN
    // -----------------------------------------------------

    const blockchainTransfer =
        await getBlockchainTransfer(
            requestId
        );

    const blockchainLand =
        await getBlockchainLand(
            request.landId
        );


    if (
        !blockchainTransfer ||
        !blockchainLand
    ) {
        fail(
            "Blockchain state could not be read.",
            409
        );
    }

    if (blockchainTransfer[6] !== true) {
    fail(
        "Blockchain transfer does not exist.",
        409
    );
}

if (String(blockchainTransfer[0]) !== String(requestId)) {
    fail(
        "Blockchain transfer ID mismatch.",
        409
    );
}

if (String(blockchainTransfer[1]) !== String(request.landId)) {
    fail(
        "Blockchain transfer land ID mismatch.",
        409
    );
}


    const transferStatus =
        Number(
            blockchainTransfer[4]
        );


    const blockchainOwner =
        String(
            blockchainLand[8]
        ).toLowerCase();


    const buyer =
        getIdentityByUserId(
            request.buyerId
        );


    if (
        !buyer ||
        !buyer.walletAddress
    ) {
        fail(
            "Registered buyer wallet could not be found.",
            409
        );
    }


    const buyerWallet =
        buyer.walletAddress.toLowerCase();


    // STATUS 3 = COMPLETED

    if (
        transferStatus !== 3
    ) {
        fail(
            `Blockchain transfer is not completed. Current status: ${transferStatus}`,
            409
        );
    }


    if (
        blockchainOwner !==
        buyerWallet
    ) {
        fail(
            "Blockchain owner does not match the registered buyer wallet.",
            409
        );
    }


    const completedAt =
        now();


    const previousOwnerId =
        land.currentOwnerId;


    // =====================================================
    // SYNCHRONIZE DATABASE
    // =====================================================

    const transaction =
        db.transaction(() => {


            db.prepare(`
                UPDATE lands

                SET

                    current_owner_id = ?,

                    owner_type = ?,

                    ownership_status = ?,

                    status = ?,

                    updated_at = ?

                WHERE land_id = ?
            `).run(

                request.buyerId,

                "CITIZEN",

                "CITIZEN_OWNED",

                "ALLOCATED",

                completedAt,

                request.landId
            );


            db.prepare(`
                UPDATE land_requests

                SET

                    status = ?,

                    reviewed_by = ?,

                    approved_at = ?,

                    completed_at = ?,

                    updated_at = ?

                WHERE request_id = ?
            `).run(

                REQUEST_STATUS.COMPLETED,

                officerId,

                completedAt,

                completedAt,

                completedAt,

                requestId
            );


            // =================================================
            // EXACTLY 16 COLUMNS
            // EXACTLY 16 PLACEHOLDERS
            // EXACTLY 16 VALUES
            // =================================================

            db.prepare(`
                INSERT INTO land_events (

                    land_id,

                    request_id,

                    event_type,

                    previous_owner_id,

                    new_owner_id,

                    previous_area,

                    new_area,

                    previous_land_use,

                    new_land_use,

                    previous_land_type,

                    new_land_type,

                    reason,

                    performed_by,

                    blockchain_reference,

                    description,

                    created_at

                )

                VALUES (

                    ?, ?, ?, ?,

                    ?, ?, ?, ?,

                    ?, ?, ?, ?,

                    ?, ?, ?, ?

                )
            `).run(

                request.landId,

                requestId,

                REQUEST_TYPES.OWNERSHIP_TRANSFER,

                previousOwnerId,

                request.buyerId,

                land.parcelArea,

                land.parcelArea,

                land.landUseType,

                land.landUseType,

                land.landType,

                land.landType,

                request.reason,

                officerId,

                requestId,

                "Ownership transfer recovered from completed blockchain transaction.",

                completedAt
            );
        });


    transaction();


    // =====================================================
    // FINAL REGISTERED DOCUMENT
    // =====================================================

    let finalDocument = null;


    try {

        finalDocument =
            await createDocument({

                documentType:
                    "LAND_TRANSFER_RECORD",

                landId:
                    request.landId,

                requestId,

                transactionId:
                    requestId,

                citizenId:
                    request.buyerId,

                sellerId:
                    request.sellerId,

                officerId,

                officerWallet:
                    officer.walletAddress,

                createdBy:
                    officerId
            });

    } catch (error) {

        console.error(
            "Recovery final document generation failed:",

            error.stack ||
            error.message
        );


        finalDocument = {

            status:
                "FAILED",

            error:
                error.message

                
        };
                let preliminaryDocument = null;
        let preliminaryDocumentError = null;

        if (request.preliminaryDocumentId) {
            try {
                preliminaryDocument =
                    await updatePreliminaryDocumentStatus(
                        request.preliminaryDocumentId,
                        "APPROVED",
                        officerId
                    );
            } catch (preliminaryError) {
                preliminaryDocumentError =
                    preliminaryError.message;

                console.error(
                    "Preliminary document approval update failed:",
                    preliminaryError.stack ||
                    preliminaryError.message
                );
            }
        }
    }


    createAuditSafely({

        entityType:
            "LAND_REQUEST",

        entityId:
            requestId,

        action:
            "REQUEST_APPROVAL_RECOVERED",

        performedBy:
            officerId,

        details: {

            landId:
                request.landId,

            requestType:
                request.requestType,

            previousOwner:
                previousOwnerId,

            newOwner:
                request.buyerId,

            blockchainTransferStatus:
                "COMPLETED",

            blockchainOwner:
                blockchainOwner
        }
    });


    return {

        requestId,
        preliminaryDocument,

        preliminaryDocumentError,

        landId:
            request.landId,

        status:
            REQUEST_STATUS.COMPLETED,

        recovery:
            true,

        blockchain: {

            transferStatus:
                "COMPLETED",

            ownerWallet:
                blockchainOwner
        },

        document:
            finalDocument
    };
}


// =========================================================
// EXPORTS
// =========================================================

module.exports = {

    REQUEST_TYPES,

    REQUEST_STATUS,

    createRequest,

    getRequestById,

    getRequests,

    acceptRequest,

    reviewRequest,

    approveRequest,

    recoverFinalDocument,

    rejectRequest,

    getLandHistory,

    recoverCompletedTransfer
};
