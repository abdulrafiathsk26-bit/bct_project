const fs = require("fs");
const path = require("path");
const crypto = require("crypto");
const PDFDocument = require("pdfkit");

const db = require("../../database/database");

const {
    getLandById
} = require("./land.service");

const {
    getIdentityByUserId
} = require("./identity.service");
const {
    uploadFileToIPFS,
    getFileFromIPFS
} = require("./ipfs.service");
const {
    anchorDocument
} = require("./blockchain.service");


// =========================================================
// GENERATED DOCUMENT DIRECTORIES
// =========================================================

const generatedRootDirectory = path.join(
    __dirname,
    "../../documents/generated"
);

const preliminaryDirectory = path.join(
    generatedRootDirectory,
    "preliminary"
);

const finalDirectory = path.join(
    generatedRootDirectory,
    "final"
);

const allocationDirectory = path.join(
    finalDirectory,
    "allocation"
);

const transferDirectory = path.join(
    finalDirectory,
    "transfer"
);

const modificationDirectory = path.join(
    finalDirectory,
    "modifications"
);


[
    generatedRootDirectory,
    preliminaryDirectory,
    finalDirectory,
    allocationDirectory,
    transferDirectory,
    modificationDirectory
].forEach(directory => {

    if (!fs.existsSync(directory)) {

        fs.mkdirSync(
            directory,
            {
                recursive: true
            }
        );

    }

});


// =========================================================
// CONSTANTS
// =========================================================

const DOCUMENT_TYPES = {

    ALLOCATION:
        "LAND_ALLOCATION_RECORD",

    TRANSFER:
        "LAND_TRANSFER_RECORD",

    AREA_MODIFICATION:
        "LAND_AREA_MODIFICATION_RECORD",

    LAND_USE_MODIFICATION:
        "LAND_USE_MODIFICATION_RECORD",

    LAND_TYPE_MODIFICATION:
        "LAND_TYPE_MODIFICATION_RECORD",

    MODIFICATION:
        "LAND_MODIFICATION_RECORD"

};


// =========================================================
// ERROR HELPER
// =========================================================

function fail(
    message,
    statusCode = 400
) {

    const error =
        new Error(message);

    error.statusCode =
        statusCode;

    throw error;

}


// =========================================================
// DOCUMENT ID
// =========================================================

function generateDocumentId() {

    const year =
        new Date().getFullYear();

    const result =
        db.prepare(`
            SELECT COUNT(*) AS count
            FROM documents
        `).get();

    const number =
        String(
            result.count + 1
        ).padStart(
            4,
            "0"
        );

    return `DOC-${year}-${number}`;

}


// =========================================================
// LAND HISTORY
// =========================================================

function getLandHistory(
    landId
) {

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
    `).all(
        landId
    );

}


// =========================================================
// PREVIOUS OWNERS
// =========================================================

function getPreviousOwners(
    landId
) {

    return db.prepare(`
        SELECT DISTINCT

            u.user_id AS userId,
            u.name AS name

        FROM land_events e

        LEFT JOIN users u
            ON u.user_id =
               e.previous_owner_id

        WHERE
            e.land_id = ?
            AND e.previous_owner_id IS NOT NULL

        ORDER BY e.created_at DESC

        LIMIT 3
    `).all(
        landId
    );

}


// =========================================================
// TRANSFER COUNT
// =========================================================

function getTransferCount(
    landId
) {

    const result =
        db.prepare(`
            SELECT COUNT(*) AS count

            FROM land_events

            WHERE land_id = ?

              AND event_type =
                  'OWNERSHIP_TRANSFER'
        `).get(
            landId
        );

    return result.count;

}


// =========================================================
// RECENT MODIFICATIONS
// =========================================================

function getRecentModifications(
    landId
) {

    return db.prepare(`
        SELECT

            event_type AS eventType,

            previous_area AS previousArea,
            new_area AS newArea,

            previous_land_use AS previousLandUse,
            new_land_use AS newLandUse,

            previous_land_type AS previousLandType,
            new_land_type AS newLandType,

            reason,
            created_at AS createdAt

        FROM land_events

        WHERE land_id = ?

        ORDER BY created_at DESC

        LIMIT 4
    `).all(
        landId
    );

}


// =========================================================
// REQUEST LOOKUP
// =========================================================

function getRequestById(
    requestId
) {

    if (!requestId) {

        return null;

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
            agreed_amount AS agreedAmount,

            current_area AS currentArea,
            requested_area AS requestedArea,

            current_area_unit AS currentAreaUnit,
            requested_area_unit AS requestedAreaUnit,

            current_land_use AS currentLandUse,
            requested_land_use AS requestedLandUse,

            current_land_type AS currentLandType,
            requested_land_type AS requestedLandType,

            requested_details AS requestedDetails,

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
    `).get(
        requestId
    );

}


// =========================================================
// FORMAT HELPERS
// =========================================================

function value(
    input
) {

    if (
        input === null ||
        input === undefined ||
        input === ""
    ) {

        return "N/A";

    }

    return String(input);

}


function shortWallet(
    wallet
) {

    if (!wallet) {

        return "N/A";

    }

    const text =
        String(wallet);

    if (text.length <= 22) {

        return text;

    }

    return (
        `${text.slice(0, 10)}...` +
        `${text.slice(-8)}`
    );

}


function shortText(
    text,
    maxLength = 85
) {

    const result =
        value(text);

    if (
        result.length <=
        maxLength
    ) {

        return result;

    }

    return (
        result.slice(
            0,
            maxLength - 3
        ) + "..."
    );

}


function formatDate(
    date
) {

    if (!date) {

        return "N/A";

    }

    const parsed =
        new Date(date);

    if (
        Number.isNaN(
            parsed.getTime()
        )
    ) {

        return value(date);

    }

    return parsed.toLocaleString(
        "en-IN",
        {
            year: "numeric",
            month: "short",
            day: "2-digit",
            hour: "2-digit",
            minute: "2-digit"
        }
    );

}


// =========================================================
// DOCUMENT TITLE
// =========================================================

function getDocumentTitle(
    documentType,
    preliminary = false
) {

    if (preliminary) {

        if (
            documentType ===
            "PRELIMINARY_LAND_MODIFICATION"
        ) {

            return (
                "PRELIMINARY MODIFICATION RECORD"
            );

        }

        return (
            "PRELIMINARY TRANSFER RECORD"
        );

    }


    switch (documentType) {

        case DOCUMENT_TYPES.ALLOCATION:

            return (
                "FINAL LAND ALLOCATION RECORD"
            );

        case DOCUMENT_TYPES.TRANSFER:

            return (
                "FINAL LAND TRANSFER RECORD"
            );

        case DOCUMENT_TYPES.AREA_MODIFICATION:

            return (
                "FINAL LAND MODIFICATION RECORD"
            );

        case DOCUMENT_TYPES.LAND_USE_MODIFICATION:

            return (
                "FINAL LAND MODIFICATION RECORD"
            );

        case DOCUMENT_TYPES.LAND_TYPE_MODIFICATION:

            return (
                "FINAL LAND MODIFICATION RECORD"
            );

        case DOCUMENT_TYPES.MODIFICATION:

            return (
                "FINAL LAND MODIFICATION RECORD"
            );

        default:

            return (
                "LAND RECORD SYSTEM RECORD"
            );

    }

}


// =========================================================
// DOCUMENT DIRECTORY
// =========================================================

function getDocumentOutputDirectory(
    documentType,
    preliminary
) {

    if (preliminary) {

        return preliminaryDirectory;

    }

    if (
        documentType ===
        DOCUMENT_TYPES.ALLOCATION
    ) {

        return allocationDirectory;

    }

    if (
        documentType ===
        DOCUMENT_TYPES.TRANSFER
    ) {

        return transferDirectory;

    }

    return modificationDirectory;

}


// =========================================================
// PDF HEADER
// =========================================================

function drawHeader(
    pdf,
    title,
    documentId,
    preliminary
) {

    const pageWidth =
        pdf.page.width;

    const margin = 42;

    const contentWidth =
        pageWidth -
        margin * 2;

    let y = 30;


    // -----------------------------------------------------
    // WATERMARK / CENTRAL SEAL
    // -----------------------------------------------------

    pdf.save();

    pdf
        .opacity(0.035)
        .circle(
            pageWidth / 2,
            170,
            76
        )
        .lineWidth(2)
        .stroke("#555555");

    pdf
        .opacity(0.035)
        .font("Helvetica-Bold")
        .fontSize(13)
        .fillColor("#555555")
        .text(
            "LAND RECORDS",
            pageWidth / 2 - 65,
            150,
            {
                width: 130,
                align: "center"
            }
        );

    pdf
        .font("Helvetica")
        .fontSize(6)
        .text(
            "REGISTRY • SYSTEM RECORD",
            pageWidth / 2 - 65,
            168,
            {
                width: 130,
                align: "center"
            }
        );

    pdf.restore();


    // -----------------------------------------------------
    // MAIN HEADER
    // -----------------------------------------------------

    pdf
        .font("Helvetica-Bold")
        .fontSize(17)
        .fillColor("#111111")
        .text(
            "LAND RECORD REGISTRY",
            margin,
            y,
            {
                width: contentWidth,
                align: "center"
            }
        );

    y += 21;


    pdf
        .font("Helvetica")
        .fontSize(8)
        .fillColor("#555555")
        .text(
            "BLOCKCHAIN LAND RECORD MANAGEMENT SYSTEM",
            margin,
            y,
            {
                width: contentWidth,
                align: "center"
            }
        );

    y += 21;


    pdf
        .font("Helvetica-Bold")
        .fontSize(11)
        .fillColor("#111111")
        .text(
            title,
            margin,
            y,
            {
                width: contentWidth,
                align: "center"
            }
        );

    y += 18;


    pdf
        .font("Helvetica")
        .fontSize(7)
        .fillColor("#666666")
        .text(
            `Document ID: ${documentId}`,
            margin,
            y,
            {
                width: contentWidth,
                align: "right"
            }
        );

    y += 12;


    pdf
        .strokeColor("#999999")
        .lineWidth(0.6)
        .moveTo(
            margin,
            y
        )
        .lineTo(
            margin + contentWidth,
            y
        )
        .stroke();


    y += 13;


    return y;

}


// =========================================================
// SECTION
// =========================================================

function drawSection(
    pdf,
    title,
    y,
    margin,
    width
) {

    pdf
        .save()
        .rect(
            margin,
            y,
            width,
            18
        )
        .fill("#eeeeee")
        .restore();

    pdf
        .font("Helvetica-Bold")
        .fontSize(8)
        .fillColor("#222222")
        .text(
            title,
            margin + 7,
            y + 5,
            {
                width: width - 14,
                lineBreak: false
            }
        );

    return y + 25;

}


// =========================================================
// TWO COLUMN FIELD
// =========================================================

function drawTwoFields(
    pdf,
    label1,
    value1,
    label2,
    value2,
    y,
    margin,
    width
) {

    const gap = 18;

    const columnWidth =
        (width - gap) / 2;


    drawField(
        pdf,
        label1,
        value1,
        margin,
        y,
        columnWidth
    );


    drawField(
        pdf,
        label2,
        value2,
        margin +
            columnWidth +
            gap,
        y,
        columnWidth
    );


    return y + 25;

}


// =========================================================
// FIELD
// =========================================================

function drawField(
    pdf,
    label,
    fieldValue,
    x,
    y,
    width
) {

    pdf
        .font("Helvetica-Bold")
        .fontSize(6.8)
        .fillColor("#666666")
        .text(
            label,
            x,
            y,
            {
                width,
                lineBreak: false
            }
        );


    pdf
        .font("Helvetica")
        .fontSize(8.4)
        .fillColor("#111111")
        .text(
            shortText(
                fieldValue,
                62
            ),
            x,
            y + 10,
            {
                width,
                height: 16,
                lineBreak: false
            }
        );

}


// =========================================================
// FULL WIDTH FIELD
// =========================================================

function drawFullField(
    pdf,
    label,
    fieldValue,
    y,
    margin,
    width
) {

    drawField(
        pdf,
        label,
        fieldValue,
        margin,
        y,
        width
    );

    return y + 25;

}


// =========================================================
// STATUS STAMP
// =========================================================

function drawStatusStamp(
    pdf,
    status
) {

    const pageWidth =
        pdf.page.width;

    const normalized =
        String(status || "PENDING")
            .toUpperCase();


    let text =
        "PENDING REVIEW";

    let border =
        "#b57900";

    let fill =
        "#fff4d6";


    if (
        normalized ===
        "APPROVED"
    ) {

        text =
            "APPROVED";

        border =
            "#198754";

        fill =
            "#e7f6ec";

    }


    if (
        normalized ===
        "REJECTED"
    ) {

        text =
            "REJECTED";

        border =
            "#b02a37";

        fill =
            "#fdebed";

    }


    pdf.save();

    pdf.translate(
        pageWidth / 2,
        205
    );

    pdf.rotate(
        -16
    );


    pdf
        .opacity(0.18)
        .roundedRect(
            -100,
            -25,
            200,
            50,
            5
        )
        .lineWidth(2)
        .stroke(border);


    pdf
        .opacity(0.08)
        .roundedRect(
            -100,
            -25,
            200,
            50,
            5
        )
        .fill(fill);


    pdf
        .opacity(0.20)
        .font("Helvetica-Bold")
        .fontSize(18)
        .fillColor(border)
        .text(
            text,
            -95,
            -8,
            {
                width: 190,
                align: "center"
            }
        );


    pdf.restore();

}


// =========================================================
// FOOTER
// =========================================================

function drawFooter(
    pdf,
    documentId,
    preliminary
) {

    const pageHeight =
        pdf.page.height;

    const margin = 42;

    const width =
        pdf.page.width -
        margin * 2;


    pdf
        .strokeColor("#bbbbbb")
        .lineWidth(0.5)
        .moveTo(
            margin,
            pageHeight - 52
        )
        .lineTo(
            margin + width,
            pageHeight - 52
        )
        .stroke();


    pdf
        .font("Helvetica")
        .fontSize(6.5)
        .fillColor("#777777")
        .text(
            preliminary
                ? `Document ID: ${documentId} | PRELIMINARY RECORD | Page 1 of 1`
                : `Document ID: ${documentId} | SYSTEM RECORD | Page 1 of 1`,
            margin,
            pageHeight - 42,
            {
                width,
                align: "center"
            }
        );

}


// =========================================================
// SYSTEM NOTICE
// =========================================================

function drawSystemNotice(
    pdf,
    y,
    margin,
    width,
    preliminary
) {

    y =
        drawSection(
            pdf,
            "SYSTEM NOTICE",
            y,
            margin,
            width
        );


    const text =
        preliminary

            ? "This is a system-generated preliminary record. It represents a proposed transaction submitted for verification and authority review. It does not by itself transfer ownership or constitute a final deed or title document."

            : "This is a system-generated record of the Blockchain Land Record Management System. It is not represented as a legally valid government deed, title document, lease, or statutory instrument.";


    pdf
        .font("Helvetica")
        .fontSize(6.8)
        .fillColor("#444444")
        .text(
            text,
            margin,
            y,
            {
                width,
                height: 34,
                lineBreak: true
            }
        );

}


// =========================================================
// RENDER ALLOCATION PDF
// =========================================================

function renderAllocationPdf(
    pdf,
    payload
) {

    const {
        documentId,
        land,
        currentOwner,
        officer,
        transactionId,
        allocationId,
        allocationReason,
        allocationType,
        allocationTenure,
        considerationAmount,
        effectiveDate
    } = payload;


    const margin = 42;

    const width =
        pdf.page.width -
        margin * 2;


    let y =
        drawHeader(
            pdf,
            getDocumentTitle(
                DOCUMENT_TYPES.ALLOCATION
            ),
            documentId,
            false
        );


    y =
        drawSection(
            pdf,
            "DOCUMENT INFORMATION",
            y,
            margin,
            width
        );


    y =
        drawTwoFields(
            pdf,
            "Document ID",
            documentId,
            "Document Type",
            "Government Land Allocation",
            y,
            margin,
            width
        );


    y =
        drawTwoFields(
            pdf,
            "Transaction Reference",
            transactionId,
            "Allocation ID",
            allocationId,
            y,
            margin,
            width
        );


    y =
        drawSection(
            pdf,
            "PROPERTY DETAILS",
            y,
            margin,
            width
        );


    y =
        drawTwoFields(
            pdf,
            "Land Record ID",
            land.landId,
            "Survey Number",
            land.surveyNumber,
            y,
            margin,
            width
        );


    y =
        drawTwoFields(
            pdf,
            "Parcel ID",
            land.parcelIdentifier,
            "Area",
            `${value(land.parcelArea)} ${value(land.areaUnit)}`,
            y,
            margin,
            width
        );


    y =
        drawTwoFields(
            pdf,
            "Land Type",
            land.landType,
            "Land Use",
            land.landUseType,
            y,
            margin,
            width
        );


    y =
        drawTwoFields(
            pdf,
            "Region",
            land.regionId,
            "Zone",
            land.zone,
            y,
            margin,
            width
        );


    y =
        drawSection(
            pdf,
            "ALLOCATION DETAILS",
            y,
            margin,
            width
        );


    y =
        drawTwoFields(
            pdf,
            "Allocation Type",
            allocationType ||
                "Government Land Allocation",
            "Effective Date",
            effectiveDate
                ? formatDate(effectiveDate)
                : formatDate(new Date()),
            y,
            margin,
            width
        );


    y =
        drawTwoFields(
            pdf,
            "Tenure / Lease",
            allocationTenure
                ? `${allocationTenure} years`
                : "Not specified",
            "Consideration",
            considerationAmount !== null &&
            considerationAmount !== undefined &&
            considerationAmount !== ""
                ? `INR ${considerationAmount}`
                : "Not specified",
            y,
            margin,
            width
        );


    y =
        drawFullField(
            pdf,
            "Allocation Reason",
            allocationReason,
            y,
            margin,
            width
        );


    y =
        drawSection(
            pdf,
            "BENEFICIARY",
            y,
            margin,
            width
        );


    y =
        drawTwoFields(
            pdf,
            "Beneficiary",
            currentOwner
                ? currentOwner.name
                : "N/A",
            "Party ID",
            currentOwner
                ? currentOwner.userId
                : "N/A",
            y,
            margin,
            width
        );


    y =
        drawSection(
            pdf,
            "AUTHORITY VERIFICATION",
            y,
            margin,
            width
        );


    y =
        drawTwoFields(
            pdf,
            "Land Officer",
            officer
                ? officer.name
                : "N/A",
            "Officer Region",
            officer
                ? officer.regionId
                : land.regionId,
            y,
            margin,
            width
        );


    y =
        drawTwoFields(
            pdf,
            "Land Status",
            "ALLOCATED",
            "Record Status",
            "REGISTERED",
            y,
            margin,
            width
        );


    drawSystemNotice(
        pdf,
        y,
        margin,
        width,
        false
    );


    drawFooter(
        pdf,
        documentId,
        false
    );

}


// =========================================================
// RENDER PRELIMINARY PDF
// =========================================================

function renderPreliminaryPdf(
    pdf,
    payload
) {

    const {
        documentId,
        documentType,
        land,
        currentOwner,
        proposedBuyer,
        request,
        officer,
        previousOwners = [],
        transferCount = 0,
        recentModifications = [],
        preliminaryStatus = "PENDING"
    } = payload;


    const margin = 42;

    const width =
        pdf.page.width -
        margin * 2;


    let y =
        drawHeader(
            pdf,
            getDocumentTitle(
                documentType,
                true
            ),
            documentId,
            true
        );


    // -----------------------------------------------------
    // STATUS STAMP
    // -----------------------------------------------------

    drawStatusStamp(
        pdf,
        preliminaryStatus
    );


    // -----------------------------------------------------
    // DOCUMENT INFORMATION
    // -----------------------------------------------------

    y =
        drawSection(
            pdf,
            "DOCUMENT INFORMATION",
            y,
            margin,
            width
        );


    y =
        drawTwoFields(
            pdf,
            "Document ID",
            documentId,
            "Document Type",
            documentType,
            y,
            margin,
            width
        );


    y =
        drawTwoFields(
            pdf,
            "Request ID",
            request
                ? request.requestId
                : "N/A",
            "Generated",
            formatDate(new Date()),
            y,
            margin,
            width
        );


    // -----------------------------------------------------
    // PROPERTY DETAILS
    // -----------------------------------------------------

    y =
        drawSection(
            pdf,
            "PROPERTY DETAILS",
            y,
            margin,
            width
        );


    y =
        drawTwoFields(
            pdf,
            "Land Record ID",
            land.landId,
            "Survey Number",
            land.surveyNumber,
            y,
            margin,
            width
        );


    y =
        drawTwoFields(
            pdf,
            "Parcel ID",
            land.parcelIdentifier,
            "Area",
            `${value(land.parcelArea)} ${value(land.areaUnit)}`,
            y,
            margin,
            width
        );


    y =
        drawTwoFields(
            pdf,
            "Land Type",
            land.landType,
            "Land Use",
            land.landUseType,
            y,
            margin,
            width
        );


    y =
        drawTwoFields(
            pdf,
            "Region",
            land.regionId,
            "Zone",
            land.zone,
            y,
            margin,
            width
        );


    // -----------------------------------------------------
    // TRANSFER
    // -----------------------------------------------------

    const isTransfer =
        request &&
        request.requestType ===
            "OWNERSHIP_TRANSFER";


    if (isTransfer) {

        y =
            drawSection(
                pdf,
                "PROPOSED TRANSFER",
                y,
                margin,
                width
            );


        y =
            drawTwoFields(
                pdf,
                "Current Owner",
                currentOwner
                    ? currentOwner.name
                    : "N/A",
                "Seller ID",
                request.sellerId,
                y,
                margin,
                width
            );


        y =
            drawTwoFields(
                pdf,
                "Proposed Buyer",
                proposedBuyer
                    ? proposedBuyer.name
                    : "N/A",
                "Buyer ID",
                request.buyerId,
                y,
                margin,
                width
            );


        y =
            drawTwoFields(
                pdf,
                "Agreed Amount",
                request.agreedAmount !== null &&
                request.agreedAmount !== undefined &&
                request.agreedAmount !== ""
                    ? `INR ${request.agreedAmount}`
                    : "Not specified",
                "Request Status",
                request.status,
                y,
                margin,
                width
            );


        y =
            drawFullField(
                pdf,
                "Reason",
                request.reason,
                y,
                margin,
                width
            );

    }


    // -----------------------------------------------------
    // MODIFICATION
    // -----------------------------------------------------

    if (!isTransfer) {

        y =
            drawSection(
                pdf,
                "PROPOSED MODIFICATION",
                y,
                margin,
                width
            );


        y =
            drawTwoFields(
                pdf,
                "Request Type",
                request
                    ? request.requestType
                    : "LAND_MODIFICATION",
                "Request Status",
                request
                    ? request.status
                    : preliminaryStatus,
                y,
                margin,
                width
            );


        y =
            drawTwoFields(
                pdf,
                "Current Area",
                request
                    ? `${value(request.currentArea)} ${value(request.currentAreaUnit)}`
                    : "N/A",
                "Requested Area",
                request
                    ? `${value(request.requestedArea)} ${value(request.requestedAreaUnit)}`
                    : "N/A",
                y,
                margin,
                width
            );


        y =
            drawTwoFields(
                pdf,
                "Current Land Use",
                request
                    ? request.currentLandUse
                    : "N/A",
                "Requested Land Use",
                request
                    ? request.requestedLandUse
                    : "N/A",
                y,
                margin,
                width
            );


        y =
            drawTwoFields(
                pdf,
                "Current Land Type",
                request
                    ? request.currentLandType
                    : "N/A",
                "Requested Land Type",
                request
                    ? request.requestedLandType
                    : "N/A",
                y,
                margin,
                width
            );


        y =
            drawFullField(
                pdf,
                "Requested Details",
                request
                    ? request.requestedDetails
                    : "N/A",
                y,
                margin,
                width
            );


        y =
            drawFullField(
                pdf,
                "Reason",
                request
                    ? request.reason
                    : "N/A",
                y,
                margin,
                width
            );

    }


    // -----------------------------------------------------
    // LAND HISTORY
    // -----------------------------------------------------

    y =
        drawSection(
            pdf,
            "LAND HISTORY",
            y,
            margin,
            width
        );


    y =
        drawTwoFields(
            pdf,
            "Previous Owners",
            previousOwners.length
                ? previousOwners
                    .map(
                        owner =>
                            owner.name ||
                            owner.userId
                    )
                    .join(", ")
                : "None recorded",
            "Transfer Count",
            transferCount,
            y,
            margin,
            width
        );


    y =
        drawFullField(
            pdf,
            "Recent Activity",
            recentModifications.length
                ? `${recentModifications.length} recent land event(s) recorded`
                : "No recent modifications recorded",
            y,
            margin,
            width
        );


    // -----------------------------------------------------
    // AUTHORITY
    // -----------------------------------------------------

    y =
        drawSection(
            pdf,
            "AUTHORITY REVIEW",
            y,
            margin,
            width
        );


    y =
        drawTwoFields(
            pdf,
            "Land Officer",
            officer
                ? officer.name
                : "Pending assignment",
            "Officer Region",
            officer
                ? officer.regionId
                : land.regionId,
            y,
            margin,
            width
        );


    y =
        drawTwoFields(
            pdf,
            "Review Status",
            preliminaryStatus ===
                "APPROVED"
                ? "APPROVED"
                : preliminaryStatus ===
                  "REJECTED"
                    ? "REJECTED"
                    : "PENDING AUTHORITY REVIEW",
            "Record Type",
            "PRELIMINARY",
            y,
            margin,
            width
        );


    drawSystemNotice(
        pdf,
        y,
        margin,
        width,
        true
    );


    drawFooter(
        pdf,
        documentId,
        true
    );

}


// =========================================================
// RENDER FINAL TRANSFER / MODIFICATION PDF
// =========================================================

function renderFinalTransactionPdf(
    pdf,
    payload
) {

    const {
        documentId,
        documentType,
        land,
        currentOwner,
        proposedBuyer,
        previousOwners = [],
        transferCount = 0,
        recentModifications = [],
        request,
        officer,
        transactionId
    } = payload;


    const margin = 42;

    const width =
        pdf.page.width -
        margin * 2;


    let y =
        drawHeader(
            pdf,
            getDocumentTitle(
                documentType,
                false
            ),
            documentId,
            false
        );


    // -----------------------------------------------------
    // DOCUMENT
    // -----------------------------------------------------

    y =
        drawSection(
            pdf,
            "DOCUMENT INFORMATION",
            y,
            margin,
            width
        );


    y =
        drawTwoFields(
            pdf,
            "Document ID",
            documentId,
            "Document Type",
            documentType,
            y,
            margin,
            width
        );


    y =
        drawTwoFields(
            pdf,
            "Request / Transaction",
            transactionId,
            "Generated",
            formatDate(new Date()),
            y,
            margin,
            width
        );


    // -----------------------------------------------------
    // PROPERTY
    // -----------------------------------------------------

    y =
        drawSection(
            pdf,
            "PROPERTY DETAILS",
            y,
            margin,
            width
        );


    y =
        drawTwoFields(
            pdf,
            "Land Record ID",
            land.landId,
            "Survey Number",
            land.surveyNumber,
            y,
            margin,
            width
        );


    y =
        drawTwoFields(
            pdf,
            "Parcel ID",
            land.parcelIdentifier,
            "Area",
            `${value(land.parcelArea)} ${value(land.areaUnit)}`,
            y,
            margin,
            width
        );


    y =
        drawTwoFields(
            pdf,
            "Land Type",
            land.landType,
            "Land Use",
            land.landUseType,
            y,
            margin,
            width
        );


    y =
        drawTwoFields(
            pdf,
            "Region",
            land.regionId,
            "Zone",
            land.zone,
            y,
            margin,
            width
        );


    // -----------------------------------------------------
    // OWNERSHIP
    // -----------------------------------------------------

    y =
        drawSection(
            pdf,
            "CURRENT OWNERSHIP",
            y,
            margin,
            width
        );


    y =
        drawTwoFields(
            pdf,
            "Owner ID",
            land.currentOwnerId,
            "Owner Type",
            land.ownerType,
            y,
            margin,
            width
        );


    y =
        drawTwoFields(
            pdf,
            "Owner Name",
            currentOwner
                ? currentOwner.name
                : "N/A",
            "Ownership Status",
            land.ownershipStatus,
            y,
            margin,
            width
        );


    // -----------------------------------------------------
    // TRANSFER
    // -----------------------------------------------------

    if (
        documentType ===
        DOCUMENT_TYPES.TRANSFER
    ) {

        y =
            drawSection(
                pdf,
                "TRANSFER DETAILS",
                y,
                margin,
                width
            );


        y =
            drawTwoFields(
                pdf,
                "Previous Owner",
                request
                    ? request.sellerId
                    : "N/A",
                "New Owner",
                request
                    ? request.buyerId
                    : "N/A",
                y,
                margin,
                width
            );


        y =
            drawTwoFields(
                pdf,
                "Buyer Name",
                proposedBuyer
                    ? proposedBuyer.name
                    : "N/A",
                "Buyer Wallet",
                proposedBuyer
                    ? shortWallet(
                        proposedBuyer.walletAddress
                    )
                    : "N/A",
                y,
                margin,
                width
            );


        y =
            drawTwoFields(
                pdf,
                "Transfer Amount",
                request &&
                request.agreedAmount !== null &&
                request.agreedAmount !== undefined &&
                request.agreedAmount !== ""
                    ? `INR ${request.agreedAmount}`
                    : "Not specified",
                "Status",
                "COMPLETED",
                y,
                margin,
                width
            );


        y =
            drawFullField(
                pdf,
                "Reason",
                request
                    ? request.reason
                    : "N/A",
                y,
                margin,
                width
            );

    }


    // -----------------------------------------------------
    // MODIFICATION
    // -----------------------------------------------------

    if (
        documentType !==
        DOCUMENT_TYPES.TRANSFER
    ) {

        y =
            drawSection(
                pdf,
                "MODIFICATION DETAILS",
                y,
                margin,
                width
            );


        y =
            drawTwoFields(
                pdf,
                "Modification Type",
                request
                    ? request.requestType
                    : documentType,
                "Status",
                "COMPLETED",
                y,
                margin,
                width
            );


        y =
            drawTwoFields(
                pdf,
                "Previous Area",
                request
                    ? `${value(request.currentArea)} ${value(request.currentAreaUnit)}`
                    : "N/A",
                "Updated Area",
                request
                    ? `${value(request.requestedArea)} ${value(request.requestedAreaUnit)}`
                    : "N/A",
                y,
                margin,
                width
            );


        y =
            drawTwoFields(
                pdf,
                "Previous Land Use",
                request
                    ? request.currentLandUse
                    : "N/A",
                "Updated Land Use",
                request
                    ? request.requestedLandUse
                    : "N/A",
                y,
                margin,
                width
            );


        y =
            drawTwoFields(
                pdf,
                "Previous Land Type",
                request
                    ? request.currentLandType
                    : "N/A",
                "Updated Land Type",
                request
                    ? request.requestedLandType
                    : "N/A",
                y,
                margin,
                width
            );


        y =
            drawFullField(
                pdf,
                "Requested Details",
                request
                    ? request.requestedDetails
                    : "N/A",
                y,
                margin,
                width
            );


        y =
            drawFullField(
                pdf,
                "Reason",
                request
                    ? request.reason
                    : "N/A",
                y,
                margin,
                width
            );

    }


    // -----------------------------------------------------
    // HISTORY
    // -----------------------------------------------------

    y =
        drawSection(
            pdf,
            "LAND HISTORY",
            y,
            margin,
            width
        );


    y =
        drawTwoFields(
            pdf,
            "Previous Owners",
            previousOwners.length
                ? previousOwners
                    .map(
                        owner =>
                            `${owner.name || owner.userId}`
                    )
                    .join(", ")
                : "None recorded",
            "Total Transfers",
            transferCount,
            y,
            margin,
            width
        );


    y =
        drawFullField(
            pdf,
            "Latest Activity",
            recentModifications.length
                ? `${formatDate(recentModifications[0].createdAt)} | ${recentModifications[0].eventType}`
                : "No recent activity",
            y,
            margin,
            width
        );


    // -----------------------------------------------------
    // AUTHORITY
    // -----------------------------------------------------

    y =
        drawSection(
            pdf,
            "AUTHORITY VERIFICATION",
            y,
            margin,
            width
        );


    y =
        drawTwoFields(
            pdf,
            "Land Officer",
            officer
                ? officer.name
                : "N/A",
            "Officer ID",
            officer
                ? officer.userId
                : "N/A",
            y,
            margin,
            width
        );


    y =
        drawTwoFields(
            pdf,
            "Officer Region",
            officer
                ? officer.regionId
                : land.regionId,
            "Verification Status",
            "VERIFIED",
            y,
            margin,
            width
        );


    y =
        drawFullField(
            pdf,
            "Officer Wallet",
            officer
                ? shortWallet(
                    officer.walletAddress
                )
                : "N/A",
            y,
            margin,
            width
        );


    // -----------------------------------------------------
    // BLOCKCHAIN VERIFICATION
    // -----------------------------------------------------

    y =
        drawSection(
            pdf,
            "BLOCKCHAIN VERIFICATION",
            y,
            margin,
            width
        );


    y =
        drawTwoFields(
            pdf,
            "Transaction Reference",
            transactionId,
            "Record Status",
            "REGISTERED",
            y,
            margin,
            width
        );


    drawSystemNotice(
        pdf,
        y,
        margin,
        width,
        false
    );


    drawFooter(
        pdf,
        documentId,
        false
    );

}

// =========================================================
// RENDER LEASE AGREEMENT PDF
// =========================================================

function renderLeaseAgreementPdf(pdf, payload) {

    const {
        documentId,
        land,
        transactionId,
        allocationId,
        allocationReason,
        considerationAmount,
        effectiveDate,
        leaseId,
        lessor,
        lessee,
        allocatedBy,
        startDate,
        endDate,
        officer
    } = payload;

    const margin = 42;

    const width =
        pdf.page.width - margin * 2;

    let y = drawHeader(
        pdf,
        "GOVERNMENT LAND LEASE AGREEMENT",
        documentId,
        false
    );

    y = drawSection(
        pdf,
        "DOCUMENT INFORMATION",
        y,
        margin,
        width
    );

    y = drawTwoFields(
        pdf,
        "Document ID",
        documentId,
        "Lease ID",
        leaseId,
        y,
        margin,
        width
    );

    y = drawTwoFields(
        pdf,
        "Allocation ID",
        allocationId,
        "Transaction Reference",
        transactionId,
        y,
        margin,
        width
    );

    y = drawSection(
        pdf,
        "PROPERTY DETAILS",
        y,
        margin,
        width
    );

    y = drawTwoFields(
        pdf,
        "Land Record ID",
        land.landId,
        "Survey Number",
        land.surveyNumber,
        y,
        margin,
        width
    );

    y = drawTwoFields(
        pdf,
        "Parcel ID",
        land.parcelIdentifier,
        "Parcel Area",
        `${value(land.parcelArea)} ${value(land.areaUnit)}`,
        y,
        margin,
        width
    );

    y = drawTwoFields(
        pdf,
        "Land Type",
        land.landType,
        "Land Use",
        land.landUseType,
        y,
        margin,
        width
    );

    y = drawTwoFields(
        pdf,
        "Region",
        land.regionId,
        "Zone",
        land.zone,
        y,
        margin,
        width
    );

    y = drawSection(
        pdf,
        "LEASE PARTIES",
        y,
        margin,
        width
    );

    y = drawTwoFields(
        pdf,
        "Lessor / Supervisory Authority",
        lessor ? lessor.name : "N/A",
        "Lessor ID",
        lessor ? lessor.userId : "N/A",
        y,
        margin,
        width
    );

    y = drawTwoFields(
        pdf,
        "Lessee",
        lessee ? lessee.name : "N/A",
        "Lessee ID",
        lessee ? lessee.userId : "N/A",
        y,
        margin,
        width
    );

    y = drawSection(
        pdf,
        "LEASE TERMS",
        y,
        margin,
        width
    );

    y = drawTwoFields(
        pdf,
        "Lease Start Date",
        startDate ? formatDate(startDate) : "N/A",
        "Lease End Date",
        endDate ? formatDate(endDate) : "N/A",
        y,
        margin,
        width
    );

    y = drawTwoFields(
        pdf,
        "Consideration",
        considerationAmount !== null &&
        considerationAmount !== undefined &&
        considerationAmount !== ""
            ? `INR ${considerationAmount}`
            : "Not specified",
        "Effective Date",
        effectiveDate
            ? formatDate(effectiveDate)
            : "N/A",
        y,
        margin,
        width
    );

    y = drawFullField(
        pdf,
        "Lease Purpose / Reason",
        allocationReason,
        y,
        margin,
        width
    );

    y = drawSection(
        pdf,
        "AUTHORITY VERIFICATION",
        y,
        margin,
        width
    );

    y = drawTwoFields(
        pdf,
        "Executing Officer",
        allocatedBy
            ? allocatedBy.name
            : officer
                ? officer.name
                : "N/A",
        "Officer ID",
        allocatedBy
            ? allocatedBy.userId
            : officer
                ? officer.userId
                : "N/A",
        y,
        margin,
        width
    );

    y = drawTwoFields(
        pdf,
        "Officer Region",
        allocatedBy
            ? allocatedBy.regionId
            : land.regionId,
        "Lease Status",
        "ACTIVE",
        y,
        margin,
        width
    );

    drawSystemNotice(
        pdf,
        y,
        margin,
        width,
        false
    );

    drawFooter(
        pdf,
        documentId,
        false
    );
}
// =========================================================
// GENERATE PDF
// =========================================================

async function generatePdfFile(
    payload,
    existingFilePath = null
) {

    const {
        documentId,
        documentType,
        preliminary = false
    } = payload;


    const directory =
        existingFilePath
            ? path.dirname(
                existingFilePath
            )
            : getDocumentOutputDirectory(
                documentType,
                preliminary
            );


    if (
        !fs.existsSync(
            directory
        )
    ) {

        fs.mkdirSync(
            directory,
            {
                recursive: true
            }
        );

    }


    const filePath =
        existingFilePath ||
        path.join(
            directory,
            `${documentId}.pdf`
        );


    return new Promise(
        (
            resolve,
            reject
        ) => {

            const pdf =
                new PDFDocument(
                    {
                        size: "A4",
                        margin: 0,
                        autoFirstPage: true
                    }
                );


            const stream =
                fs.createWriteStream(
                    filePath
                );


            pdf.pipe(stream);


            try {

                if (
    documentType ===
    "LAND_LEASE_RECORD"
) {

    renderLeaseAgreementPdf(
        pdf,
        payload
    );

} else if (
    documentType ===
    DOCUMENT_TYPES.ALLOCATION
) {

    renderAllocationPdf(
        pdf,
        payload
    );

} else if (
    preliminary
) {

    renderPreliminaryPdf(
        pdf,
        payload
    );

} else {

    renderFinalTransactionPdf(
        pdf,
        payload
    );

}


                pdf.end();

            } catch (error) {

                reject(error);

                return;

            }


            stream.on(
                "finish",
                () => {

                    resolve(
                        filePath
                    );

                }
            );


            stream.on(
                "error",
                reject
            );

        }
    );

}
async function verifyIPFSDocument(document) {
    if (!document || !document.ipfsCid) {
        throw new Error(
            "Document or IPFS CID is missing."
        );
    }

    if (!document.sha256Hash) {
        throw new Error(
            "Stored document SHA-256 hash is missing."
        );
    }

    const fileBuffer =
        await getFileFromIPFS(document.ipfsCid);

    const retrievedHash =
        calculateSha256FromBuffer(fileBuffer);

    if (
        retrievedHash.toLowerCase() !==
        String(document.sha256Hash).toLowerCase()
    ) {
        throw new Error(
            "IPFS document integrity verification failed. Retrieved content does not match the stored SHA-256 hash."
        );
    }

    return {
        verified: true,
        cid: document.ipfsCid,
        sha256Hash: retrievedHash,
        buffer: fileBuffer
    };
}

// =========================================================
// SHA-256
// =========================================================

function calculateSha256(
    filePath
) {

    const fileBuffer =
        fs.readFileSync(
            filePath
        );


    return crypto
        .createHash("sha256")
        .update(fileBuffer)
        .digest("hex");

}
function calculateSha256FromBuffer(buffer) {
    if (!Buffer.isBuffer(buffer)) {
        throw new Error(
            "Document content must be a Buffer."
        );
    }

    return crypto
        .createHash("sha256")
        .update(buffer)
        .digest("hex");
}

// =========================================================
// RESOLVE IDENTITY
// =========================================================

function resolveIdentity(
    userId
) {

    if (!userId) {

        return null;

    }


    const identity =
        getIdentityByUserId(
            userId
        );


    if (!identity) {

        fail(
            `User ${userId} not found.`,
            404
        );

    }


    return identity;

}


// =========================================================
// CREATE PRELIMINARY DOCUMENT
// =========================================================

async function createPreliminaryDocument(
    payload
) {

    const {
        requestId,

        documentType =
            "PRELIMINARY_AGREEMENT",

        landId,

        requesterId,

        buyerId = null,

        sellerId = null,

        officerId = null

    } = payload;


    if (!requestId) {

        fail(
            "Request ID is required."
        );

    }


    if (!landId) {

        fail(
            "Land ID is required."
        );

    }


    const land =
        getLandById(
            landId
        );


    if (!land) {

        fail(
            "Land record not found.",
            404
        );

    }


    const request =
        getRequestById(
            requestId
        );


    if (!request) {

        fail(
            "Land request not found.",
            404
        );

    }


    const currentOwner =
        resolveIdentity(
            land.currentOwnerId
        );


    const seller =
        resolveIdentity(
            sellerId ||
            request.sellerId
        );


    const buyer =
        resolveIdentity(
            buyerId ||
            request.buyerId
        );


    const officer =
        resolveIdentity(
            officerId
        );


    const documentId =
        generateDocumentId();


    const filePath =
        await generatePdfFile({

            documentId,

            documentType,

            land,

            currentOwner,

            proposedBuyer:
                buyer,

            previousOwners:
                getPreviousOwners(
                    landId
                ),

            transferCount:
                getTransferCount(
                    landId
                ),

            recentModifications:
                getRecentModifications(
                    landId
                ),

            request,

            officer,

            transactionId:
                requestId,

            preliminary:
                true,

            preliminaryStatus:
                "PENDING"

        });


    const createdAt =
        new Date().toISOString();


    db.prepare(`
        INSERT INTO documents (

            document_id,
            land_id,
            request_id,
            transaction_id,
            document_type,
            file_path,

            sha256_hash,
            ipfs_cid,
            blockchain_reference,

            created_by,
            created_at

        )

        VALUES (

            ?, ?, ?, ?, ?, ?,
            NULL, NULL, NULL,
            ?, ?

        )
    `).run(

        documentId,

        landId,

        requestId,

        requestId,

        documentType,

        filePath,

        requesterId ||
            request.requesterId ||
            "SYSTEM",

        createdAt

    );


    db.prepare(`
        UPDATE land_requests

        SET
            preliminary_document_id = ?,
            updated_at = ?

        WHERE request_id = ?
    `).run(

        documentId,

        createdAt,

        requestId

    );


    createAuditSafely({

        entityType:
            "DOCUMENT",

        entityId:
            documentId,

        action:
            "PRELIMINARY_DOCUMENT_CREATED",

        performedBy:
            requesterId ||
            request.requesterId ||
            "SYSTEM",

        details: {

            landId,

            requestId,

            documentType

        }

    });


    return {

        documentId,

        landId,

        requestId,

        documentType,

        filePath,

        status:
            "PRELIMINARY"

    };

}


// =========================================================
// UPDATE EXISTING PRELIMINARY DOCUMENT STATUS
// =========================================================
//
// IMPORTANT:
//
// This DOES NOT create another document.
//
// It rewrites the existing preliminary PDF using the
// same document ID and same database document record.
//
// APPROVED -> green diagonal stamp
// REJECTED -> red diagonal stamp
//
// =========================================================

async function updatePreliminaryDocumentStatus(
    documentId,
    status,
    officerId = null
) {

    const normalizedStatus =
        String(status || "")
            .toUpperCase();


    if (
        normalizedStatus !==
            "APPROVED" &&
        normalizedStatus !==
            "REJECTED"
    ) {

        fail(
            "Preliminary document status must be APPROVED or REJECTED."
        );

    }


    const document =
        getDocumentById(
            documentId
        );


    if (!document) {

        fail(
            "Preliminary document not found.",
            404
        );

    }


    const request =
        getRequestById(
            document.requestId
        );


    if (!request) {

        fail(
            "Associated land request not found.",
            404
        );

    }


    const land =
        getLandById(
            document.landId
        );


    if (!land) {

        fail(
            "Associated land record not found.",
            404
        );

    }


    const currentOwner =
        resolveIdentity(
            land.currentOwnerId
        );


    const buyer =
        resolveIdentity(
            request.buyerId
        );


    const officer =
        resolveIdentity(
            officerId ||
            request.reviewedBy
        );


    const existingFilePath =
        document.filePath;


    const filePath =
        await generatePdfFile({

            documentId,

            documentType:
                document.documentType,

            land,

            currentOwner,

            proposedBuyer:
                buyer,

            previousOwners:
                getPreviousOwners(
                    document.landId
                ),

            transferCount:
                getTransferCount(
                    document.landId
                ),

            recentModifications:
                getRecentModifications(
                    document.landId
                ),

            request,

            officer,

            transactionId:
                document.requestId,

            preliminary:
                true,

            preliminaryStatus:
                normalizedStatus

        }, existingFilePath);


    db.prepare(`
        UPDATE documents

        SET file_path = ?

        WHERE document_id = ?
    `).run(

        filePath,

        documentId

    );


    createAuditSafely({

        entityType:
            "DOCUMENT",

        entityId:
            documentId,

        action:
            "PRELIMINARY_DOCUMENT_STATUS_UPDATED",

        performedBy:
            officerId ||
            request.reviewedBy ||
            "SYSTEM",

        details: {

            requestId:
                document.requestId,

            landId:
                document.landId,

            status:
                normalizedStatus,

            sameDocumentId:
                true

        }

    });


    return {

        documentId,

        requestId:
            document.requestId,

        landId:
            document.landId,

        documentType:
            document.documentType,

        filePath,

        status:
            normalizedStatus

    };

}


// =========================================================
// CREATE FINAL DOCUMENT
// =========================================================

async function createDocument(
    payload
) {

    const {

        documentType,

        landId,

        requestId = null,

        transactionId = null,

        citizenId = null,

        sellerId = null,

        officerId = null,

        officerWallet = null,

        createdBy = null,


        // Government allocation

        allocationId = null,

        allocationReason = null,

        allocationType = null,

        allocationTenure = null,

        considerationAmount = null,

        effectiveDate = null,
        // Lease agreement
        leaseId = null,
        lessorId = null,
        lesseeId = null,
        allocatedBy = null,
        startDate = null,
        endDate = null

    } = payload;


    if (!documentType) {

        fail(
            "Document type is required."
        );

    }


    if (!landId) {

        fail(
            "Land ID is required."
        );

    }


    if (!officerWallet) {

        fail(
            "Officer wallet is required."
        );

    }


    const land =
        getLandById(
            landId
        );


    if (!land) {

        fail(
            "Land record not found.",
            404
        );

    }


    const currentOwner =
        resolveIdentity(
            citizenId ||
            land.currentOwnerId
        );


    const seller =
        resolveIdentity(
            sellerId
        );


    const officer =
        resolveIdentity(
            officerId
        );
        const lessor =
        resolveIdentity(
            lessorId
        );

    const lessee =
        resolveIdentity(
            lesseeId ||
            citizenId
        );

    const allocatingOfficer =
        resolveIdentity(
            allocatedBy ||
            officerId
        );

    let request =
        null;


    if (requestId) {

        request =
            getRequestById(
                requestId
            );


        if (!request) {

            fail(
                "Land request not found.",
                404
            );

        }

    }


    const proposedBuyer =
        request
            ? resolveIdentity(
                request.buyerId
            )
            : null;


    const documentId =
        generateDocumentId();


    const filePath =
        await generatePdfFile({

            documentId,

            documentType,

            land,

            currentOwner,

            proposedBuyer,

            previousOwners:
                getPreviousOwners(
                    landId
                ),

            transferCount:
                getTransferCount(
                    landId
                ),

            recentModifications:
                getRecentModifications(
                    landId
                ),

            request,

            officer,

            transactionId:
                transactionId ||
                requestId,

            preliminary:
                false,

            allocationId,

            allocationReason,

            allocationType,

            allocationTenure,

            considerationAmount,

            effectiveDate,

            leaseId,
            lessor,
            lessee,
            allocatedBy: allocatingOfficer,
            startDate,
            endDate

        });


    // =====================================================
    // SHA-256
    // =====================================================

    const sha256Hash =
        calculateSha256(
            filePath
        );


    // =====================================================
    // IPFS
    // =====================================================

    const ipfsResult =
        await uploadFileToIPFS(
            filePath
        );


    if (
        !ipfsResult ||
        !ipfsResult.cid
    ) {

        fail(
            "IPFS upload failed: CID was not returned.",
            502
        );

    }


    // =====================================================
    // BLOCKCHAIN ANCHOR
    // =====================================================

    const blockchainResult =
        await anchorDocument(

            officerWallet,

            documentId,

            landId,

            transactionId ||
                requestId ||
                documentId,

            documentType,

            sha256Hash,

            ipfsResult.cid

        );


    // =====================================================
    // DATABASE
    // =====================================================

    const createdAt =
        new Date().toISOString();


    db.prepare(`
        INSERT INTO documents (

            document_id,
            land_id,
            request_id,
            transaction_id,
            document_type,
            file_path,

            sha256_hash,
            ipfs_cid,
            blockchain_reference,

            created_by,
            created_at

        )

        VALUES (

            ?, ?, ?, ?, ?, ?,
            ?, ?, ?, ?, ?

        )
    `).run(

        documentId,

        landId,

        requestId,

        transactionId ||
            requestId,

        documentType,

        filePath,

        sha256Hash,

        ipfsResult.cid,

        blockchainResult.transactionHash,

        createdBy ||
            officerId ||
            "SYSTEM",

        createdAt

    );


    // =====================================================
    // LINK DOCUMENT TO LAND EVENT
    // =====================================================

    if (requestId) {

        db.prepare(`
            UPDATE land_events

            SET document_id = ?

            WHERE request_id = ?

              AND document_id IS NULL
        `).run(

            documentId,

            requestId

        );

    } else if (
        documentType ===
        DOCUMENT_TYPES.ALLOCATION
    ) {

        db.prepare(`
            UPDATE land_events

            SET document_id = ?

            WHERE event_id = (

                SELECT event_id

                FROM land_events

                WHERE land_id = ?

                  AND event_type =
                      'LAND_ALLOCATION'

                  AND document_id IS NULL

                ORDER BY event_id DESC

                LIMIT 1

            )
        `).run(

            documentId,

            landId

        );

    }


    // =====================================================
    // AUDIT
    // =====================================================

    createAuditSafely({

        entityType:
            "DOCUMENT",

        entityId:
            documentId,

        action:
            "DOCUMENT_ANCHORED",

        performedBy:
            createdBy ||
            officerId ||
            "SYSTEM",

        details: {

            landId,

            requestId,

            documentType,

            allocationId,

            allocationReason,

            allocationType,

            sha256Hash,

            ipfsCid:
                ipfsResult.cid,

            blockchainTransaction:
                blockchainResult.transactionHash

        }

    });


    // =====================================================
    // RETURN
    // =====================================================

    return {

        documentId,

        landId,

        requestId,

        transactionId:
            transactionId ||
            requestId,

        documentType,

        allocationId,

        allocationReason,

        allocationType,

        allocationTenure,

        considerationAmount,

        effectiveDate,

        filePath,

        sha256Hash,

        ipfsCid:
            ipfsResult.cid,

        blockchainReference:
            blockchainResult.transactionHash

    };

}


// =========================================================
// RESOLVE LEGACY / CURRENT DOCUMENT PATHS
// =========================================================
// Database records from earlier project locations may store absolute
// Windows paths or relative paths from the previous directory layout.
// Resolve only within this project's generated-document directory.

function resolveDocumentFilePath(document) {
    if (!document || !document.documentId) {
        return null;
    }

    const safeDocumentId = String(document.documentId);
    if (!/^[A-Za-z0-9._-]+$/.test(safeDocumentId)) {
        return null;
    }

    const projectRoot = path.resolve(__dirname, "../..");
    const generatedRoot = path.resolve(projectRoot, "documents", "generated");
    const isInsideGeneratedRoot = candidate => {
        const resolved = path.resolve(candidate);
        return resolved.startsWith(generatedRoot + path.sep) || resolved === generatedRoot;
    };

    const candidates = [];
    const storedPath = typeof document.filePath === "string" ? document.filePath.trim() : "";

    if (storedPath) {
        // Normalize Windows separators so old Windows paths can be inspected
        // on other platforms without treating the whole path as a filename.
        const normalized = storedPath.replace(/\\/g, "/");
        const marker = "/documents/generated/";
        const markerIndex = normalized.toLowerCase().lastIndexOf(marker);

        if (markerIndex >= 0) {
            const relativeFromGenerated = normalized.slice(markerIndex + marker.length);
            candidates.push(path.resolve(generatedRoot, relativeFromGenerated));
        } else if (/^[A-Za-z]:\//.test(normalized)) {
            // Old absolute path without the expected directory marker.
            candidates.push(path.resolve(generatedRoot, path.basename(normalized)));
        } else if (!path.isAbsolute(normalized)) {
            candidates.push(path.resolve(projectRoot, normalized));
        }
    }

    // The filename is stable across the old and current directory layouts.
    // These are the only directories the generator is allowed to use.
    candidates.push(
        path.join(preliminaryDirectory, `${safeDocumentId}.pdf`),
        path.join(allocationDirectory, `${safeDocumentId}.pdf`),
        path.join(transferDirectory, `${safeDocumentId}.pdf`),
        path.join(modificationDirectory, `${safeDocumentId}.pdf`),
        path.join(generatedRoot, `${safeDocumentId}.pdf`)
    );

    for (const candidate of candidates) {
        if (isInsideGeneratedRoot(candidate) && fs.existsSync(candidate) && fs.statSync(candidate).isFile()) {
            return candidate;
        }
    }

    return null;
}


// =========================================================
// GET DOCUMENT
// =========================================================

function getDocumentById(
    documentId
) {

    if (!documentId) {

        fail(
            "Document ID is required."
        );

    }


    return db.prepare(`
        SELECT

            document_id AS documentId,
            land_id AS landId,
            request_id AS requestId,
            transaction_id AS transactionId,

            document_type AS documentType,
            file_path AS filePath,

            sha256_hash AS sha256Hash,
            ipfs_cid AS ipfsCid,
            blockchain_reference AS blockchainReference,

            created_by AS createdBy,
            created_at AS createdAt

        FROM documents

        WHERE document_id = ?
    `).get(
        documentId
    );

}


// =========================================================
// GET DOCUMENTS BY LAND
// =========================================================

function getDocumentsByLand(
    landId
) {

    if (!landId) {

        fail(
            "Land ID is required."
        );

    }


    return db.prepare(`
        SELECT

            document_id AS documentId,
            land_id AS landId,
            request_id AS requestId,
            transaction_id AS transactionId,

            document_type AS documentType,
            file_path AS filePath,

            sha256_hash AS sha256Hash,
            ipfs_cid AS ipfsCid,
            blockchain_reference AS blockchainReference,

            created_by AS createdBy,
            created_at AS createdAt

        FROM documents

        WHERE land_id = ?

        ORDER BY created_at DESC
    `).all(
        landId
    );

}


// =========================================================
// GET DOCUMENTS BY REQUEST
// =========================================================

function getDocumentsByRequest(
    requestId
) {

    if (!requestId) {

        fail(
            "Request ID is required."
        );

    }


    return db.prepare(`
        SELECT

            document_id AS documentId,
            land_id AS landId,
            request_id AS requestId,
            transaction_id AS transactionId,

            document_type AS documentType,
            file_path AS filePath,

            sha256_hash AS sha256Hash,
            ipfs_cid AS ipfsCid,
            blockchain_reference AS blockchainReference,

            created_by AS createdBy,
            created_at AS createdAt

        FROM documents

        WHERE request_id = ?

        ORDER BY created_at DESC
    `).all(
        requestId
    );

}


// =========================================================
// AUDIT HELPER
// =========================================================

function createAuditSafely(
    payload
) {

    try {

        const auditService =
            require("./audit.service");


        auditService.createAuditEvent(
            payload
        );

    } catch (error) {

        console.warn(
            "Document audit failed:",
            error.message
        );

    }

}


// =========================================================
// EXPORTS
// =========================================================

module.exports = {

    createDocument,

    createPreliminaryDocument,

    updatePreliminaryDocumentStatus,

    getDocumentById,

    resolveDocumentFilePath,

    getDocumentsByLand,

    getDocumentsByRequest,

    verifyIPFSDocument,

    calculateSha256

};