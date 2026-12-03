// backend/services/blockchain.service.js

const fs = require("fs");
const path = require("path");
const { ethers } = require("ethers");

const {
    BLOCKCHAIN_RPC_URL,
    EXPECTED_NETWORK_ID
} = require("../config/blockchain");

// =========================================================
// CONFIGURATION
// =========================================================

const deploymentPath = path.join(
    __dirname,
    "../../deployment/output/LandRegistry.json"
);

if (!fs.existsSync(deploymentPath)) {
    throw new Error(
        "LandRegistry deployment artifact not found. Compile and deploy the LandRegistry contract first."
    );
}

let deployment;

try {
    deployment = JSON.parse(
        fs.readFileSync(
            deploymentPath,
            "utf8"
        )
    );
} catch (error) {
    throw new Error(
        `Unable to read LandRegistry deployment artifact: ${error.message}`
    );
}

if (
    !deployment ||
    !deployment.contractAddress ||
    !deployment.abi
) {
    throw new Error(
        "Invalid LandRegistry deployment artifact."
    );
}

const contractAddress =
    deployment.contractAddress;

const contractAbi =
    deployment.abi;

// =========================================================
// CONTRACT ADDRESS VALIDATION
// =========================================================

if (
    !ethers.isAddress(
        contractAddress
    )
) {
    throw new Error(
        `Invalid deployed contract address: ${contractAddress}`
    );
}

// =========================================================
// PROVIDER
// =========================================================

const provider =
    new ethers.JsonRpcProvider(
        BLOCKCHAIN_RPC_URL
    );

// =========================================================
// READ-ONLY CONTRACT
// =========================================================

const contract =
    new ethers.Contract(
        contractAddress,
        contractAbi,
        provider
    );

// =========================================================
// VALIDATION HELPERS
// =========================================================

function requireWallet(
    walletAddress
) {

    if (!walletAddress) {
        throw new Error(
            "Wallet address is required."
        );
    }

    if (
        !ethers.isAddress(
            walletAddress
        )
    ) {
        throw new Error(
            `Invalid wallet address: ${walletAddress}`
        );
    }
}


function requireValue(
    value,
    fieldName
) {

    if (
        value === undefined ||
        value === null ||
        value === ""
    ) {
        throw new Error(
            `${fieldName} is required.`
        );
    }
}


function requireHash(
    hash,
    fieldName = "SHA-256 hash"
) {

    requireValue(
        hash,
        fieldName
    );

    if (
        typeof hash !== "string" ||
        !/^[a-fA-F0-9]{64}$/.test(hash)
    ) {
        throw new Error(
            `${fieldName} must be a valid 64-character hexadecimal SHA-256 hash.`
        );
    }
}


function requirePositiveNumber(value, fieldName) {
    if (
        value === undefined ||
        value === null ||
        String(value).trim() === ""
    ) {
        throw new Error(`${fieldName} is required.`);
    }

    const numberValue = Number(value);

    if (
        !Number.isSafeInteger(numberValue) ||
        numberValue <= 0
    ) {
        throw new Error(
            `${fieldName} must be a positive safe integer because the contract stores it as uint256.`
        );
    }

    return numberValue;
}
function requireNonNegativeNumber(value, fieldName) {
    if (
        value === undefined ||
        value === null ||
        String(value).trim() === ""
    ) {
        throw new Error(`${fieldName} is required.`);
    }

    const numberValue = Number(value);

    if (
        !Number.isSafeInteger(numberValue) ||
        numberValue < 0
    ) {
        throw new Error(
            `${fieldName} must be a non-negative whole number.`
        );
    }

    return numberValue;
}

function transactionResult(
    receipt
) {

    if (
        !receipt ||
        !receipt.hash
    ) {
        throw new Error(
            "Blockchain transaction completed without a transaction hash."
        );
    }

    return receipt.hash;
}

// =========================================================
// NETWORK VALIDATION
// =========================================================

async function validateNetwork() {
    const network = await provider.getNetwork();

    const actualChainId = network.chainId.toString();

    /*
     * Ganache exposes:
     * eth_chainId -> 1337
     * net_version -> 5778
     *
     * EXPECTED_NETWORK_ID represents
     * the Ganache network ID in this project.
     */

    const actualNetworkId = await provider.send(
        "net_version",
        []
    );

    const expectedNetworkId = String(EXPECTED_NETWORK_ID);

    // 1. Verify the connected Ganache network ID.
    if (String(actualNetworkId) !== expectedNetworkId) {
        throw new Error(
            `Wrong blockchain network. Expected network ID ${expectedNetworkId}, but connected to network ID ${actualNetworkId}. Chain ID: ${actualChainId}.`
        );
    }

    // 2. Verify the deployment artifact's network ID.
    if (
        deployment.networkId &&
        String(deployment.networkId) !== String(actualNetworkId)
    ) {
        throw new Error(
            `Deployment artifact belongs to network ${deployment.networkId}, but connected network is ${actualNetworkId}.`
        );
    }

    // 3. Verify the deployment artifact's chain ID.
    if (
        deployment.chainId &&
        String(deployment.chainId) !== String(actualChainId)
    ) {
        throw new Error(
            `Deployment artifact belongs to chain ${deployment.chainId}, but connected chain is ${actualChainId}.`
        );
    }

    return network;
}
// =========================================================
// SIGNER
// =========================================================

async function getSigner(
    walletAddress
) {

    requireWallet(
        walletAddress
    );

    // Make sure we are connected to
    // the intended Ganache network.
    await validateNetwork();

    const accounts =
        await provider.send(
            "eth_accounts",
            []
        );

    const normalizedAddress =
        walletAddress.toLowerCase();

    const matchedAccount =
        accounts.find(
            account =>
                account.toLowerCase() ===
                normalizedAddress
        );

    if (
        !matchedAccount
    ) {
        throw new Error(
            `Wallet ${walletAddress} is not available on the connected Ganache network.`
        );
    }

    return provider.getSigner(
        matchedAccount
    );
}

// =========================================================
// WRITABLE CONTRACT
// =========================================================

async function getWritableContract(
    walletAddress
) {

    const signer =
        await getSigner(
            walletAddress
        );

    return contract.connect(
        signer
    );
}

// =========================================================
// BLOCKCHAIN STATUS
// =========================================================

async function getBlockchainStatus() {

    const network =
        await provider.getNetwork();

    const blockNumber =
        await provider.getBlockNumber();

    const accounts =
        await provider.send(
            "eth_accounts",
            []
        );

    const actualChainId =
        network.chainId.toString();

    const actualNetworkId =
        await provider.send(
            "net_version",
            []
        );

    const configuredNetworkId =
        String(
            EXPECTED_NETWORK_ID
        );

    return {

        rpcUrl:
            BLOCKCHAIN_RPC_URL,

        chainId:
            actualChainId,

        networkId:
            String(
                actualNetworkId
            ),

        configuredNetworkId,

        networkMatches:
            String(
                actualNetworkId
            ) ===
            configuredNetworkId,

        blockNumber,

        accountCount:
            accounts.length,

        accounts,

        contractAddress

    };
}

// =========================================================
// CONTRACT INFO
// =========================================================

async function getContractInfo() {

    const network =
        await provider.getNetwork();

    const blockNumber =
        await provider.getBlockNumber();

    return {

        contractName:
            deployment.contractName ||
            "LandRegistry",

        contractAddress,

        chainId:
            network.chainId.toString(),

        configuredNetworkId:
            String(
                EXPECTED_NETWORK_ID
            ),

        blockNumber,

        deployerAddress:
            deployment.deployerAddress ||
            null,

        deployedAt:
            deployment.deployedAt ||
            null

    };
}

// =========================================================
// READ — ROLE
// =========================================================

async function getBlockchainRole(
    walletAddress
) {

    requireWallet(
        walletAddress
    );

    const result =
        await contract.getRole(
            walletAddress
        );

    return {

        role:
            Number(
                result[0]
            ),

        regionId:
            result[1]

    };
}

// =========================================================
// READ — OFFICER REGION
// =========================================================

async function getOfficerRegion(
    walletAddress
) {

    requireWallet(
        walletAddress
    );

    return contract.getOfficerRegion(
        walletAddress
    );
}

// =========================================================
// READ — LAND
// =========================================================

async function getBlockchainLand(
    landId
) {

    requireValue(
        landId,
        "Land ID"
    );

    return contract.getLand(
        landId
    );
}

// =========================================================
// READ — TRANSFER
// =========================================================

async function getBlockchainTransfer(
    transferId
) {

    requireValue(
        transferId,
        "Transfer ID"
    );

    return contract.getTransfer(
        transferId
    );
}

// =========================================================
// READ — LAND UPDATE
// =========================================================

async function getBlockchainLandUpdate(
    requestId
) {

    requireValue(
        requestId,
        "Request ID"
    );

    return contract.getLandUpdate(
        requestId
    );
}

// =========================================================
// READ — DOCUMENT
// =========================================================

async function getBlockchainDocument(
    documentId
) {

    requireValue(
        documentId,
        "Document ID"
    );

    return contract.getDocument(
        documentId
    );
}

// =========================================================
// WRITE — ASSIGN OFFICER
// =========================================================

async function assignOfficer(
    supervisorWallet,
    officerWallet,
    regionId
) {

    requireWallet(
        supervisorWallet
    );

    requireWallet(
        officerWallet
    );

    requireValue(
        regionId,
        "Region ID"
    );

    const writableContract =
        await getWritableContract(
            supervisorWallet
        );

    const tx =
        await writableContract.assignOfficer(
            officerWallet,
            regionId
        );

    const receipt =
        await tx.wait();

    return {

        transactionHash:
            transactionResult(
                receipt
            ),

        walletAddress:
            officerWallet,

        regionId

    };
}

// =========================================================
// WRITE — ASSIGN CITIZEN
// =========================================================

async function assignCitizen(
    supervisorWallet,
    citizenWallet
) {

    requireWallet(
        supervisorWallet
    );

    requireWallet(
        citizenWallet
    );

    const writableContract =
        await getWritableContract(
            supervisorWallet
        );

    const tx =
        await writableContract.assignCitizen(
            citizenWallet
        );

    const receipt =
        await tx.wait();

    return {

        transactionHash:
            transactionResult(
                receipt
            ),

        walletAddress:
            citizenWallet

    };
}

// =========================================================
// WRITE — REVOKE USER ROLE
// =========================================================

async function revokeUserRole(supervisorWallet, userWallet) {
    requireWallet(supervisorWallet);
    requireWallet(userWallet);

    const writableContract = await getWritableContract(supervisorWallet);
    const tx = await writableContract.revokeUser(userWallet);
    const receipt = await tx.wait();

    return {
        transactionHash: transactionResult(receipt),
        walletAddress: userWallet
    };
}

// =========================================================
// WRITE — REGISTER LAND
// =========================================================

async function registerLand(
    officerWallet,
    landId,
    surveyNumber,
    parcelArea,
    areaUnit,
    location,
    landUseType,
    zone,
    regionId
) {

    requireWallet(
        officerWallet
    );

    requireValue(
        landId,
        "Land ID"
    );

    requireValue(
        surveyNumber,
        "Survey number"
    );

    const validatedArea = requirePositiveNumber(
    parcelArea,
    "Parcel area"
     );

    requireValue(
        areaUnit,
        "Area unit"
    );

    requireValue(
        location,
        "Location"
    );

    requireValue(
        regionId,
        "Region ID"
    );

    const writableContract =
        await getWritableContract(
            officerWallet
        );

    const tx =
        await writableContract.registerLand(

            landId,

            surveyNumber,

            String(validatedArea),

            areaUnit,

            location,

            landUseType || "",

            zone || "",

            regionId

        );

    const receipt =
        await tx.wait();

    return {

        transactionHash:
            transactionResult(
                receipt
            ),

        landId,

        surveyNumber,

        regionId

    };
}

// =========================================================
// WRITE — ALLOCATE GOVERNMENT LAND
// =========================================================

async function allocateLand(
    officerWallet,
    landId,
    citizenAddress
) {

    requireWallet(
        officerWallet
    );

    requireWallet(
        citizenAddress
    );

    requireValue(
        landId,
        "Land ID"
    );

    const writableContract =
        await getWritableContract(
            officerWallet
        );

    const tx =
        await writableContract.allocateLand(

            landId,

            citizenAddress

        );

    const receipt =
        await tx.wait();

    return {

        transactionHash:
            transactionResult(
                receipt
            ),

        landId,

        citizenAddress

    };
}

// =========================================================
// WRITE — PROPOSE TRANSFER
// =========================================================

async function proposeTransfer(
    sellerWallet,
    transferId,
    landId,
    buyerAddress,
    reason = ""
) {

    requireWallet(
        sellerWallet
    );

    requireWallet(
        buyerAddress
    );

    requireValue(
        transferId,
        "Transfer ID"
    );

    requireValue(
        landId,
        "Land ID"
    );

    const writableContract =
        await getWritableContract(
            sellerWallet
        );

    const tx =
        await writableContract.proposeTransfer(

            transferId,

            landId,

            buyerAddress,

            reason || ""

        );

    const receipt =
        await tx.wait();

    return {

        transactionHash:
            transactionResult(
                receipt
            ),

        transferId,

        landId,

        buyerAddress,

        reason:
            reason || ""

    };
}

// =========================================================
// WRITE — ACCEPT TRANSFER
// =========================================================

async function acceptTransfer(
    buyerWallet,
    transferId
) {

    requireWallet(
        buyerWallet
    );

    requireValue(
        transferId,
        "Transfer ID"
    );

    const writableContract =
        await getWritableContract(
            buyerWallet
        );

    const tx =
        await writableContract.acceptTransfer(
            transferId
        );

    const receipt =
        await tx.wait();

    return {

        transactionHash:
            transactionResult(
                receipt
            ),

        transferId

    };
}

// =========================================================
// WRITE — APPROVE TRANSFER
// =========================================================

async function approveTransfer(
    officerWallet,
    transferId
) {

    requireWallet(
        officerWallet
    );

    requireValue(
        transferId,
        "Transfer ID"
    );

    const writableContract =
        await getWritableContract(
            officerWallet
        );

    const tx =
        await writableContract.approveTransfer(
            transferId
        );

    const receipt =
        await tx.wait();

    return {

        transactionHash:
            transactionResult(
                receipt
            ),

        transferId

    };
}

// =========================================================
// WRITE — REJECT TRANSFER
// =========================================================

async function rejectTransfer(
    officerWallet,
    transferId,
    reason = ""
) {

    requireWallet(
        officerWallet
    );

    requireValue(
        transferId,
        "Transfer ID"
    );

    const writableContract =
        await getWritableContract(
            officerWallet
        );

    const tx =
        await writableContract.rejectTransfer(

            transferId,

            reason || ""

        );

    const receipt =
        await tx.wait();

    return {

        transactionHash:
            transactionResult(
                receipt
            ),

        transferId,

        reason:
            reason || ""

    };
}

// =========================================================
// WRITE — PROPOSE LAND UPDATE
// =========================================================

async function proposeLandUpdate(
    citizenWallet,
    requestId,
    landId,
    updateType,
    requestedArea,
    requestedAreaUnit,
    requestedLandUse,
    requestedLandType,
    reason
) {

    requireWallet(
        citizenWallet
    );

    requireValue(
        requestId,
        "Request ID"
    );

    requireValue(
        landId,
        "Land ID"
    );

    requireValue(
        updateType,
        "Update type"
    );

    if (
        requestedArea !== undefined &&
        requestedArea !== null &&
        requestedArea !== ""
    ) {

        requireNonNegativeNumber(
            requestedArea,
            "Requested area"
        );

    }

    const writableContract =
        await getWritableContract(
            citizenWallet
        );

    const tx =
        await writableContract.proposeLandUpdate(

            requestId,

            landId,

            updateType,

            requestedArea || 0,

            requestedAreaUnit || "",

            requestedLandUse || "",

            requestedLandType || "",

            reason || ""

        );

    const receipt =
        await tx.wait();

    return {

        transactionHash:
            transactionResult(
                receipt
            ),

        requestId,

        landId,

        updateType

    };
}

// =========================================================
// WRITE — APPROVE LAND UPDATE
// =========================================================

async function approveLandUpdate(
    officerWallet,
    requestId
) {

    requireWallet(
        officerWallet
    );

    requireValue(
        requestId,
        "Request ID"
    );

    const writableContract =
        await getWritableContract(
            officerWallet
        );

    const tx =
        await writableContract.approveLandUpdate(
            requestId
        );

    const receipt =
        await tx.wait();

    return {

        transactionHash:
            transactionResult(
                receipt
            ),

        requestId

    };
}

// =========================================================
// WRITE — REJECT LAND UPDATE
// =========================================================

async function rejectLandUpdate(
    officerWallet,
    requestId,
    reason = ""
) {

    requireWallet(
        officerWallet
    );

    requireValue(
        requestId,
        "Request ID"
    );

    const writableContract =
        await getWritableContract(
            officerWallet
        );

    const tx =
        await writableContract.rejectLandUpdate(

            requestId,

            reason || ""

        );

    const receipt =
        await tx.wait();

    return {

        transactionHash:
            transactionResult(
                receipt
            ),

        requestId,

        reason:
            reason || ""

    };
}

// =========================================================
// WRITE — ANCHOR DOCUMENT
// =========================================================

async function anchorDocument(
    officerWallet,
    documentId,
    landId,
    transactionId,
    documentType,
    sha256Hash,
    ipfsCid
) {

    requireWallet(
        officerWallet
    );

    requireValue(
        documentId,
        "Document ID"
    );

    requireValue(
        landId,
        "Land ID"
    );

    requireValue(
        transactionId,
        "Transaction ID"
    );

    requireValue(
        documentType,
        "Document type"
    );

    requireHash(
        sha256Hash,
        "SHA-256 hash"
    );

    requireValue(
        ipfsCid,
        "IPFS CID"
    );

    const writableContract =
        await getWritableContract(
            officerWallet
        );

    const tx =
        await writableContract.anchorDocument(

            documentId,

            landId,

            transactionId,

            documentType,

            sha256Hash,

            ipfsCid

        );

    const receipt =
        await tx.wait();

    return {

        transactionHash:
            transactionResult(
                receipt
            ),

        documentId,

        landId,

        transactionId,

        documentType,

        sha256Hash,

        ipfsCid

    };
}

// =========================================================
// WRITE — LEASE LIFECYCLE
// =========================================================

async function createLeaseOnBlockchain(supervisorWallet, lease) {
    requireWallet(supervisorWallet);
    requireValue(lease.leaseId, "Lease ID");
    requireValue(lease.landId, "Land ID");
    requireWallet(lease.lessorWallet);
    requireWallet(lease.lesseeWallet);
    const startsAt = requirePositiveNumber(lease.startsAt, "Lease start timestamp");
    const expiresAt = requirePositiveNumber(lease.expiresAt, "Lease expiry timestamp");
    if (expiresAt <= startsAt) throw new Error("Lease expiry must follow its start.");
    const writable = await getWritableContract(supervisorWallet);
    const tx = await writable.createLease(
        lease.leaseId, lease.landId, lease.lessorWallet,
        lease.lesseeWallet, startsAt, expiresAt
    );
    const receipt = await tx.wait();
    return { transactionHash: transactionResult(receipt) };
}

async function renewLeaseOnBlockchain(supervisorWallet, lease) {
    requireWallet(supervisorWallet);
    requireValue(lease.leaseId, "New lease ID");
    requireValue(lease.previousLeaseId, "Previous lease ID");
    const startsAt = requirePositiveNumber(lease.startsAt, "Lease start timestamp");
    const expiresAt = requirePositiveNumber(lease.expiresAt, "Lease expiry timestamp");
    if (expiresAt <= startsAt) throw new Error("Lease expiry must follow its start.");
    const writable = await getWritableContract(supervisorWallet);
    const tx = await writable.renewLease(
        lease.leaseId, lease.previousLeaseId, startsAt, expiresAt
    );
    const receipt = await tx.wait();
    return { transactionHash: transactionResult(receipt) };
}

async function terminateLeaseOnBlockchain(supervisorWallet, leaseId, reason) {
    requireWallet(supervisorWallet);
    requireValue(leaseId, "Lease ID");
    requireValue(reason, "Termination reason");
    const writable = await getWritableContract(supervisorWallet);
    const tx = await writable.terminateLease(leaseId, reason);
    const receipt = await tx.wait();
    return { transactionHash: transactionResult(receipt) };
}

async function finalizeLeaseExpiryOnBlockchain(walletAddress, leaseId) {
    requireWallet(walletAddress);
    requireValue(leaseId, "Lease ID");
    const writable = await getWritableContract(walletAddress);
    const tx = await writable.finalizeLeaseExpiry(leaseId);
    const receipt = await tx.wait();
    return { transactionHash: transactionResult(receipt) };
}

// =========================================================
// EXPORTS
// =========================================================

module.exports = {

    provider,

    contract,

    contractAddress,

    contractAbi,

    getSigner,

    getWritableContract,

    validateNetwork,

    getBlockchainStatus,

    getContractInfo,

    getBlockchainRole,

    getOfficerRegion,

    getBlockchainLand,

    getBlockchainTransfer,

    getBlockchainLandUpdate,

    getBlockchainDocument,

    assignOfficer,

    revokeUserRole,

    assignCitizen,

    registerLand,

    allocateLand,

    proposeTransfer,

    acceptTransfer,

    approveTransfer,

    rejectTransfer,

    proposeLandUpdate,

    approveLandUpdate,

    rejectLandUpdate,

    anchorDocument,

    createLeaseOnBlockchain,
    renewLeaseOnBlockchain,
    terminateLeaseOnBlockchain,
    finalizeLeaseExpiryOnBlockchain

};