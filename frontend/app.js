/* =========================================================
   BLOCKCHAIN LAND RECORD MANAGEMENT SYSTEM
   FRONTEND
   ========================================================= */


/* =========================================================
   BLOCKCHAIN LAND RECORD MANAGEMENT SYSTEM
   FRONTEND
   ========================================================= */

const API_BASE = (() => {

    // The frontend must be served over HTTP/HTTPS.
    if (
        window.location.protocol !== "http:" &&
        window.location.protocol !== "https:"
    ) {
        return null;
    }

    // Frontend served directly by the backend.
    if (window.location.port === "3000") {
        return `${window.location.origin}/api`;
    }

    // Frontend served by Live Server or another HTTP server.
    // Backend is expected on port 3000 of the same machine.
    return (
        `${window.location.protocol}//` +
        `${window.location.hostname}:3000/api`
    );

})();


let walletAddress = null;
let identity = null;
let authToken = null;
let blockchainStatus = null;
let citizens = [];
let currentRequests = [];
let currentLands = [];


/* =========================================================
   BASIC HELPERS
   ========================================================= */

const $ = (id) => document.getElementById(id);


function escapeHtml(value) {

    if (value === null || value === undefined) {
        return "-";
    }

    return String(value)
        .replaceAll("&", "&amp;")
        .replaceAll("<", "&lt;")
        .replaceAll(">", "&gt;")
        .replaceAll('"', "&quot;")
        .replaceAll("'", "&#039;");
}


function formatDate(value) {

    if (!value) {
        return "-";
    }

    try {
        return new Date(value).toLocaleString();
    } catch {
        return value;
    }
}


function hide(id) {

    $(id)?.classList.add("hidden");
}


function show(id) {

    $(id)?.classList.remove("hidden");
}


function roleLabel(role) {

    const labels = {

        PUBLIC:
            "Public",

        CITIZEN:
            "Citizen",

        LAND_ADMIN_OFFICER:
            "Land Administration Officer",

        SUPERVISORY_AUTHORITY:
            "Supervisory Authority"
    };

    return labels[role] || role || "Public";
}

/* =========================================================
   ROLE-BASED NAVIGATION
   ========================================================= */

function configureNavigation() {

    const navigation =
        $("mainNavigation");

    if (!navigation) {
        return;
    }


    const buttons =
        navigation.querySelectorAll(
            ".nav-btn"
        );


    /* -----------------------------------------
       PUBLIC
       ----------------------------------------- */

    if (!identity) {

        navigation.classList.add(
            "hidden"
        );

        return;
    }


    navigation.classList.remove(
        "hidden"
    );


    let labels = {};


    /* -----------------------------------------
       CITIZEN
       ----------------------------------------- */

    if (
        identity.role ===
        "CITIZEN"
    ) {

        labels = {

            dashboard:
                "Dashboard",

            lands:
                "My Land",

            requests:
                "My Requests",

            documents:
                "My Documents",

            history:
                "Land History",

            audit:
                null
        };
    }


    /* -----------------------------------------
       LAND ADMINISTRATION OFFICER
       ----------------------------------------- */

    else if (
        identity.role ===
        "LAND_ADMIN_OFFICER"
    ) {

        labels = {

            dashboard:
                "Dashboard",

            lands:
                "Regional Registry",

            requests:
                "Review Requests",

            documents:
                "Registry Documents",

            history:
                "Regional History",

            audit:
                "Regional Audit"
        };
    }


    /* -----------------------------------------
       SUPERVISORY AUTHORITY
       ----------------------------------------- */

    else if (
        identity.role ===
        "SUPERVISORY_AUTHORITY"
    ) {

        labels = {

            dashboard:
                "Dashboard",

            lands:
                "Land Registry",

            requests:
                "Transactions",

            documents:
                "Documents",

            history:
                "Land History",
            users:
                "User Management",

            audit:
                "System Audit"
        };
    }


    buttons.forEach(
        button => {

            const page =
                button.dataset.page;

            const label =
                labels[page];


            if (
                label === null ||
                label === undefined
            ) {

                button.classList.add(
                    "hidden"
                );

                return;
            }


            button.classList.remove(
                "hidden"
            );


            button.textContent =
                label;
        }
    );
}
/* =========================================================
   REGION LABEL
   ========================================================= */

function regionLabel(regionId) {

    const regions = {

        "REGION-01":
            "Krishna",

        "REGION-02":
            "NTR"
    };

    return (
        regions[regionId] ||
        regionId ||
        "-"
    );
}


/* =========================================================
   RESPONSE HELPERS
   ========================================================= */

function extractData(result) {

    if (!result) {
        return null;
    }

    if (result.data !== undefined) {
        return result.data;
    }

    if (result.identity !== undefined) {
        return result.identity;
    }

    return result;
}


function extractArray(result) {

    if (Array.isArray(result)) {
        return result;
    }

    if (Array.isArray(result?.data)) {
        return result.data;
    }

    if (Array.isArray(result?.lands)) {
        return result.lands;
    }

    if (Array.isArray(result?.requests)) {
        return result.requests;
    }

    if (Array.isArray(result?.documents)) {
        return result.documents;
    }

    if (Array.isArray(result?.events)) {
        return result.events;
    }

    if (Array.isArray(result?.audit)) {
        return result.audit;
    }

    return [];
}


/* =========================================================
   NOTIFICATIONS
   ========================================================= */

function notify(message, type = "info") {

    const notification =
        $("notification");

    if (!notification) {
        return;
    }

    notification.textContent =
        message;

    notification.className =
        `notification ${type}`;

    notification.classList.remove(
        "hidden"
    );

    clearTimeout(
        window.notificationTimer
    );

    window.notificationTimer =
        setTimeout(
            () => {
                notification.classList.add(
                    "hidden"
                );
            },
            5000
        );
}


/* =========================================================
   API
   ========================================================= */


async function api(
    path,
    options = {}
) {

    // STOP if API_BASE could not be initialized.
    if (!API_BASE) {
        throw new Error(
            "Open the frontend through Live Server or the backend HTTP server."
        );
    }

    // SEND REQUEST TO BACKEND
    const response =
        await fetch(
            `${API_BASE}${path}`,
            {
                ...options,

                headers: {
                    "Content-Type":
                        "application/json",

                    ...(authToken ? { Authorization: `Bearer ${authToken}` } : {}),
                    ...(options.headers || {})
                }
            }
        );

    const text =
        await response.text();

    let result = {};

    try {

        result =
            text
                ? JSON.parse(text)
                : {};

    } catch {

        result = {
            message: text
        };
    }

    if (!response.ok) {

        const error =
            new Error(
                result.message ||
                result.error ||
                `Request failed (${response.status})`
            );

        error.status =
            response.status;

        throw error;
    }

    return result;
}

// =========================================================
// META MASK WALLET SIGNATURE
// =========================================================


async function requestWalletSignature(address, serverMessage = null) {
    const message = serverMessage || [
        "Blockchain Land Record Management System",
        "",
        "Wallet ownership confirmation",
        `Wallet: ${address}`,
        `Origin: ${window.location.origin}`,
        `Timestamp: ${new Date().toISOString()}`,
        "",
        "Sign this message to confirm that you control this wallet.",
        "This signature does not submit a blockchain transaction."
    ].join("\n");

    try {
        // Convert UTF-8 message to hexadecimal for personal_sign.
        const messageBytes =
            new TextEncoder().encode(message);

        const messageHex =
            "0x" +
            Array.from(messageBytes)
                .map(byte =>
                    byte.toString(16).padStart(2, "0")
                )
                .join("");

        const signature =
            await window.ethereum.request({
                method: "personal_sign",
                params: [
                    messageHex,
                    address
                ]
            });

        if (!signature) {
            throw new Error(
                "Wallet signature was not returned."
            );
        }

        return signature;

    } catch (error) {
        if (error.code === 4001) {
            throw new Error(
                "Wallet signature was rejected. Login cancelled."
            );
        }

        throw error;
    }
}

/* =========================================================
   WALLET / LOGIN
   ========================================================= */

async function connectWallet() {
    if (!window.ethereum) {
        notify(
            "MetaMask is not installed.",
            "error"
        );

        return;
    }

    try {
        const accounts =
            await window.ethereum.request({
                method: "eth_requestAccounts"
            });

        if (!accounts || !accounts.length) {
            throw new Error(
                "No MetaMask account was selected."
            );
        }

        const selectedWallet =
            accounts[0].toLowerCase();

        // Do not save the new wallet to sessionStorage yet.
        walletAddress = selectedWallet;

        // Confirm that this wallet has a registered identity.
        const registered =
            await loadIdentity();

        await loadBlockchain();

        if (!registered) {
            walletAddress = null;
            identity = null;

            sessionStorage.removeItem("lr_wallet");

            updateSessionUI();

            notify(
                "This MetaMask account is not registered in the land-record system.",
                "error"
            );

            return;
        }

        // Check the active MetaMask chain before completing login.
        // Block login if MetaMask is connected to the wrong network.
        const networkMatches = await verifyMetaMaskNetwork();
        if (!networkMatches) {
            walletAddress = null;
            identity = null;
            authToken = null;

            sessionStorage.removeItem("lr_wallet");

            updateSessionUI();

            return;
        }

        // Persist the session only after successful signing.
        sessionStorage.setItem(
            "lr_wallet",
            selectedWallet
        );

        updateSessionUI();

        await initializeApplication();

        notify(
            `Connected as ${identity.name}.`,
            "success"
        );

    } catch (error) {
        console.error(
            "Wallet connection error:",
            error
        );

        // Do not leave a half-completed login behind.
        walletAddress = null;
        identity = null;
        authToken = null;

        sessionStorage.removeItem("lr_wallet");

        updateSessionUI();

        notify(
            error.message || "Wallet connection failed.",
            "error"
        );
    }
}

/* =========================================================
   IDENTITY
   ========================================================= */

async function loadIdentity() {
    if (!walletAddress) {
        identity = null;
        authToken = null;
        return false;
    }

    try {
        const challengeResult = await api("/identity/challenge", {
            method: "POST",
            body: JSON.stringify({ walletAddress })
        });
        const challenge = extractData(challengeResult);
        const signature = await requestWalletSignature(walletAddress, challenge.message);
        const verifyResult = await api("/identity/verify", {
            method: "POST",
            body: JSON.stringify({ challengeId: challenge.challengeId, signature })
        });
        const session = extractData(verifyResult);
        authToken = session.token;
        identity = session.identity;
        return !!(authToken && identity);
    } catch (error) {
        console.warn("Wallet authentication failed:", error.message);
        identity = null;
        authToken = null;
        return false;
    }
}

/* =========================================================
   BLOCKCHAIN STATUS
   ========================================================= */

async function loadBlockchain() {

    try {

        const result =
            await api(
                "/blockchain/status"
            );


        const statusData =
            extractData(result);

        blockchainStatus =
            statusData?.blockchain ||
            statusData?.data?.blockchain ||
            statusData;


        if ($("networkBadge")) {

            $("networkBadge").textContent =
                "Blockchain Online";

            $("networkBadge").className =
                "badge online";
        }

        return true;


    } catch (error) {

        blockchainStatus = null;


        if ($("networkBadge")) {

            $("networkBadge").textContent =
                "Blockchain Offline";

            $("networkBadge").className =
                "badge offline";
        }

        return false;
    }
}

// =========================================================
// METAMASK NETWORK VERIFICATION
// =========================================================


async function verifyMetaMaskNetwork() {
    if (!window.ethereum) {
        notify(
            "MetaMask is not installed.",
            "warning"
        );

        return false;
    }

    try {
        const walletChainHex =
            await window.ethereum.request({
                method: "eth_chainId"
            });

        const walletChainId =
            BigInt(walletChainHex);

        // Ganache chain ID is strictly 1337 (0x539).
        const requiredChainId = 1337n;

        const backendChainValue =
            blockchainStatus?.chainId;

        if (
            backendChainValue === undefined ||
            backendChainValue === null
        ) {
            throw new Error(
                "Backend blockchain chain ID is unavailable."
            );
        }

        const backendChainId =
            BigInt(backendChainValue);

        const networkMatches =
            walletChainId === requiredChainId &&
            backendChainId === requiredChainId;

        const badge =
            $("networkBadge");

        if (!networkMatches) {
            if (badge) {
                badge.textContent =
                    "Wrong MetaMask Network";

                badge.className =
                    "badge offline";
            }

            notify(
                `Unsupported network. Both backend and MetaMask must use chain ID 1337. MetaMask: ${walletChainId.toString()}, backend: ${backendChainId.toString()}.`,
                "warning"
            );

            return false;
        }

        if (badge) {
            badge.textContent =
                "Blockchain Online";

            badge.className =
                "badge online";
        }

        return true;

    } catch (error) {
        console.error(
            "MetaMask chain verification error:",
            error
        );

        const badge =
            $("networkBadge");

        if (badge) {
            badge.textContent =
                "Network Verification Failed";

            badge.className =
                "badge offline";
        }

        notify(
            error.message ||
            "Unable to verify the active MetaMask network.",
            "warning"
        );

        return false;
    }
}


/* =========================================================
   SESSION UI
   ========================================================= */

function updateSessionUI() {

    const loggedIn =
        !!identity;


    $("connectWalletBtn")
        ?.classList.toggle(
            "hidden",
            loggedIn
        );


    $("logoutWalletBtn")
        ?.classList.toggle(
            "hidden",
            !loggedIn
        );


    if ($("sessionLabel")) {

        $("sessionLabel").textContent =
            loggedIn
                ? `${identity.name} Â· ${roleLabel(identity.role)}`
                : "Public";
    }


    $("mainNavigation")
        ?.classList.toggle(
            "hidden",
            !loggedIn
        );

    configureNavigation();

    $("publicHero")
        ?.classList.toggle(
            "hidden",
            loggedIn
        );
}


/* =========================================================
   LOGOUT
   ========================================================= */

function logoutApplication() {

    walletAddress = null;

    identity = null;
    authToken = null;

    blockchainStatus = null;

    currentRequests = [];

    currentLands = [];


    sessionStorage.removeItem(
        "lr_wallet"
    );


    updateSessionUI();


    renderPublicDashboard();


    showPage("dashboard");


    notify(
        "Application session logged out.",
        "info"
    );
}


/* =========================================================
   APPLICATION INITIALIZATION
   ========================================================= */

async function initializeApplication() {

    if (!identity) {

        renderPublicDashboard();

        return;
    }


    configureRoleActions();


    configureRequestForm();


    await Promise.allSettled([

        loadDashboard(),

        loadRequests(),

        loadDocuments(),

        loadAudit()

    ]);


    showPage("dashboard");
}


/* =========================================================
   PAGE NAVIGATION
   ========================================================= */

function showPage(page) {

    /*
     * Public users are allowed to use only
     * the public dashboard and land search.
     */

    if (
        !identity &&
        page !== "dashboard" &&
        page !== "lands"
    ) {

        page = "dashboard";
    }


    document
        .querySelectorAll(".page")
        .forEach(
            section => {
                section.classList.add(
                    "hidden"
                );
            }
        );


    const target =
        $(`page-${page}`);


    if (target) {

        target.classList.remove(
            "hidden"
        );
    }


    const leasesNav = $("leasesNavButton");
    if (leasesNav) {
        leasesNav.classList.toggle(
            "hidden",
            !identity || identity.role !== "SUPERVISORY_AUTHORITY"
        );
    }
    const zonesNav = $("zonesNavButton");
    if (zonesNav) {
        zonesNav.classList.toggle("hidden", !identity || identity.role !== "SUPERVISORY_AUTHORITY");
    }

    document
        .querySelectorAll(".nav-btn")
        .forEach(
            button => {

                button.classList.toggle(
                    "active",
                    button.dataset.page === page
                );
            }
        );


    switch (page) {

        case "dashboard":

            loadDashboard();

            break;


        case "lands":

            loadAllLands();

            break;


        case "requests":

            if (!identity) {
                break;
            }

            configureRequestForm();

            loadRequests();

            break;


        case "documents":

            if (!identity) {
                break;
            }

            loadDocuments();

            break;


        case "history":

            if (!identity) {
                break;
            }

            break;
        case "users":

            if (
                !identity ||
                identity.role !== "SUPERVISORY_AUTHORITY"
            ) {
                showPage("dashboard");
                return;
            }

            loadUserManagement();
            break;


        case "zones":
            if (!identity || identity.role !== "SUPERVISORY_AUTHORITY") {
                showPage("dashboard");
                return;
            }
            loadZoneManagement();
            break;

        case "leases":
            if (!identity || identity.role !== "SUPERVISORY_AUTHORITY") {
                showPage("dashboard");
                return;
            }
            loadLeaseManagement();
            break;

        case "audit":

            if (
        !identity ||
        (
            identity.role !==
                "LAND_ADMIN_OFFICER" &&
            identity.role !==
                "SUPERVISORY_AUTHORITY"
        )
    ) {

        showPage(
            "dashboard"
        );

        return;
    }


    loadAudit();

    break;
    }
}


/* =========================================================
   PUBLIC DASHBOARD
   ========================================================= */

function renderPublicDashboard() {

    $("dashboardTitle").textContent =
        "Public Land Search";


    $("dashboardSubtitle").textContent =
        "Search publicly permitted land information.";


    $("statsGrid").innerHTML = `

        <div class="stat">

            <span>
                Access
            </span>

            <strong>
                Public
            </strong>

            <small>
                Limited registry view
            </small>

        </div>


        <div class="stat">

            <span>
                Blockchain
            </span>

            <strong>
                ${
                    blockchainStatus
                        ? "Online"
                        : "Offline"
                }
            </strong>

            <small>
                Live network status
            </small>

        </div>

    `;


    $("roleDashboard").innerHTML = `

        <div class="card">

            <div class="card-title">

                <div>

                    <span class="eyebrow">
                        PUBLIC REGISTRY
                    </span>

                    <h3>
                        Search the land registry
                    </h3>

                    <p>
                        Search by Land ID or Survey Number.
                        Only permitted public information
                        is displayed.
                    </p>

                </div>

            </div>


            <button
                class="btn primary"
                onclick="showPage('lands')"
            >
                Search Land
            </button>

        </div>

    `;
}


/* =========================================================
   DASHBOARD
   ========================================================= */

async function loadDashboard() {

    if (!identity) {

        renderPublicDashboard();

        return;
    }


    try {

        const [
            landResult,
            requestResult
        ] = await Promise.all([

            api("/lands"),

            api("/requests")

        ]);


        let lands =
            extractArray(
                landResult
            );


        let requests =
            extractArray(
                requestResult
            );
        let citizenLeasedLands = [];

        if (identity.role === "CITIZEN") {
            try {
                const leaseResult = await api("/gis/my-leases");
                citizenLeasedLands = extractArray(leaseResult);
            } catch (leaseError) {
                console.warn("Unable to load citizen lease records:", leaseError.message);
            }
        }


        /* -----------------------------------------
           CITIZEN
           ----------------------------------------- */

        if (
            identity.role ===
            "CITIZEN"
        ) {

            const ownedLands = lands.filter(
                land => land.currentOwnerId === identity.userId
            );
            lands = [
                ...ownedLands,
                ...citizenLeasedLands.filter(
                    leased => !ownedLands.some(owned => owned.landId === leased.landId)
                )
            ];


            requests =
                requests.filter(
                    request =>
                        request.requesterId ===
                            identity.userId ||

                        request.sellerId ===
                            identity.userId ||

                        request.buyerId ===
                            identity.userId
                );
        }


        /* -----------------------------------------
           LAND OFFICER
           ----------------------------------------- */

        else if (
            identity.role ===
            "LAND_ADMIN_OFFICER"
        ) {

            lands =
                lands.filter(
                    land =>
                        land.regionId ===
                        identity.regionId
                );
        }


        /* -----------------------------------------
           STORE CURRENT DATA
           ----------------------------------------- */

        currentLands =
            lands;


        currentRequests =
            requests;


        /* -----------------------------------------
           RENDER DASHBOARD
           ----------------------------------------- */

        renderDashboardStats(
            lands,
            requests
        );


        renderRoleDashboard(
            lands,
            requests
        );


    } catch (error) {

        console.error(
            "Dashboard error:",
            error
        );


        notify(
            "Unable to refresh dashboard.",
            "error"
        );
    }
}

/* =========================================================
   DASHBOARD STATS
   ========================================================= */

function renderDashboardStats(
    lands,
    requests
) {

    const pending =
        requests.filter(
            request =>
                request.status !==
                    "COMPLETED" &&

                request.status !==
                    "REJECTED"
        ).length;


    const completed =
        requests.filter(
            request =>
                request.status ===
                "COMPLETED"
        ).length;


    $("statsGrid").innerHTML = `

        <div class="stat">

            <span>
                Land Records
            </span>

            <strong>
                ${lands.length}
            </strong>

            <small>
                ${
                    identity.role === "CITIZEN"
                        ? "Currently owned"
                        : "Accessible records"
                }
            </small>

        </div>


        <div class="stat">

            <span>
                Pending Requests
            </span>

            <strong>
                ${pending}
            </strong>

            <small>
                Active workflow
            </small>

        </div>


        <div class="stat">

            <span>
                Completed
            </span>

            <strong>
                ${completed}
            </strong>

            <small>
                Registered transactions
            </small>

        </div>


        <div class="stat">

            <span>
                Blockchain
            </span>

            <strong>
                ${
                    blockchainStatus
                        ? "Online"
                        : "Offline"
                }
            </strong>

            <small>
                Local Ganache network
            </small>

        </div>

    `;
}


/* =========================================================
   ROLE DASHBOARD
   ========================================================= */

function renderRoleDashboard(
    lands,
    requests
) {

    let cards = [];


    /* -----------------------------------------
       CITIZEN
       ----------------------------------------- */

    if (
        identity.role ===
        "CITIZEN"
    ) {

        cards = [

            {
                title:
                    "My Land",

                value:
                    `${lands.length} record(s)`,

                description:
                    "View land you own and parcels currently leased to you.",

                action:
                    "showPage('lands')"
            },


            {
                title:
                    "Requests",

                value:
                    `${requests.length} request(s)`,

                description:
                    "Create transfers and monitor land modifications.",

                action:
                    "showPage('requests')"
            },


            {
                title:
                    "Documents",

                value:
                    "Registered records",

                description:
                    "View preliminary and final system documents.",

                action:
                    "showPage('documents')"
            }

        ];
    }


    /* -----------------------------------------
       LAND ADMINISTRATION OFFICER
       ----------------------------------------- */

    else if (
        identity.role ===
        "LAND_ADMIN_OFFICER"
    ) {

        const reviewCount =
            requests.filter(
                request =>
                    request.status ===
                    "PENDING_AUTHORITY_REVIEW"
            ).length;


        cards = [

            {
                title:
                    "Regional Registry",

                value:
                    `${lands.length} parcel(s)`,

                description:
                    `Land records within ${regionLabel(identity.regionId)}.`,

                action:
                    "showPage('lands')"
            },


            {
                title:
                    "Pending Review",

                value:
                    `${reviewCount} request(s)`,

                description:
                    "Validate and process citizen requests.",

                action:
                    "showPage('requests')"
            },


            {
                title:
                    "Officer Operations",

                value:
                    "Register / Allocate",

                description:
                    "Manage authorized land administration operations.",

                action:
                    "showPage('lands')"
            }

        ];
    }


    /* -----------------------------------------
       SUPERVISOR
       ----------------------------------------- */

    else if (
        identity.role ===
        "SUPERVISORY_AUTHORITY"
    ) {

        cards = [

            {
                title:
                    "Registry",

                value:
                    `${lands.length} record(s)`,

                description:
                    "System-wide land overview.",

                action:
                    "showPage('lands')"
            },


            {
                title:
                    "Transactions",

                value:
                    `${requests.length} request(s)`,

                description:
                    "Review system transaction lifecycle.",

                action:
                    "showPage('requests')"
            },


            {
                title:
                    "Audit",

                value:
                    "System activity",

                description:
                    "Inspect administrative and transaction activity.",

                action:
                    "showPage('audit')"
            }

        ];
    }


    $("roleDashboard").innerHTML = `

        <div class="card-grid">

            ${
                cards
                    .map(
                        card => `

                        <article class="card">

                            <span class="eyebrow">
                                ${escapeHtml(card.title)}
                            </span>

                            <h3>
                                ${escapeHtml(card.value)}
                            </h3>

                            <p>
                                ${escapeHtml(card.description)}
                            </p>

                            <button
                                class="btn secondary"
                                onclick="${card.action}"
                            >
                                Open
                            </button>

                        </article>

                    `
                    )
                    .join("")
            }

        </div>

    `;
}


/* =========================================================
   ROLE ACTIONS
   ========================================================= */

function configureRoleActions() {

    const actions =
        $("landActions");

    if (!actions) {
        return;
    }

    if (
        identity?.role ===
        "LAND_ADMIN_OFFICER"
    ) {

        actions.innerHTML = `

            <div class="panel-heading">

                <div>

                    <span class="eyebrow">
                        OFFICER OPERATIONS
                    </span>

                    <h3>
                        Regional Land Administration
                    </h3>

                    <p>
                        Register new parcels or allocate
                        available government land.
                    </p>

                </div>

            </div>

            <div class="actions">

                <button
                    id="registerLandButton"
                    type="button"
                    class="btn primary"
                    onclick="openRegister()"
                >
                    Register New Land
                </button>

                <button
                    id="allocationButton"
                    type="button"
                    class="btn secondary"
                    onclick="openAllocation()"
                >
                    Allocate Government Land
                </button>

            </div>
        `;

        return;
    }

    actions.innerHTML = "";
}

/* =========================================================
   LAND REGISTRY
   ========================================================= */

async function loadAllLands() {

    /*
     * Public users must never receive the complete
     * registry through the "Show Records" action.
     */

    if (!identity) {

        notify(
            "Public access requires a specific Land ID or Survey Number search.",
            "info"
        );

        return;
    }


    try {

        const result =
            await api("/lands");


        let lands =
            extractArray(result);


        /* CITIZEN */

        if (
            identity.role ===
            "CITIZEN"
        ) {
            const ownedLands = lands.filter(
                land => land.currentOwnerId === identity.userId
            );
            let leasedLands = [];
            try {
                const leaseResult = await api("/gis/my-leases");
                leasedLands = extractArray(leaseResult);
            } catch (leaseError) {
                console.warn("Unable to load leased parcels:", leaseError.message);
            }
            lands = [
                ...ownedLands,
                ...leasedLands.filter(leased =>
                    !ownedLands.some(owned => owned.landId === leased.landId)
                )
            ];
        }


        /* OFFICER */

        else if (
            identity.role ===
            "LAND_ADMIN_OFFICER"
        ) {

            lands =
                lands.filter(
                    land =>
                        land.regionId ===
                        identity.regionId
                );
        }


        currentLands =
            lands;


        renderLands(
            lands
        );


    } catch (error) {

        showError(
            "landResults",
            error.message
        );
    }
}


/* =========================================================
   LAND SEARCH
   ========================================================= */

async function searchLand() {

    const input =
        $("landSearchInput");


    const query =
        input?.value.trim();


    if (!query) {

        notify(
            "Enter a Land ID or Survey Number.",
            "error"
        );

        return;
    }


    try {

        let land = null;


        /* -----------------------------------------
           LAND ID
           ----------------------------------------- */

        if (
            query
                .toUpperCase()
                .startsWith("LR-")
        ) {

            const result =
                await api(
                    `/lands/${encodeURIComponent(query)}`
                );


            land =
                extractData(
                    result
                );
        }


        /* -----------------------------------------
           SURVEY NUMBER
           ----------------------------------------- */

        else {

            const result =
                await api(
                    "/lands"
                );


            const lands =
                extractArray(
                    result
                );


            land =
                lands.find(
                    item =>
                        String(
                            item.surveyNumber
                        ).toLowerCase() ===
                        query.toLowerCase()
                );
        }


        renderLands(
            land
                ? [land]
                : []
        );


    } catch (error) {

        showError(
            "landResults",
            error.message
        );
    }
}


/* =========================================================
   LAND CARD
   ========================================================= */

function renderLands(lands) {

    if (!lands.length) {

        $("landResults").innerHTML = `

            <div class="empty">

                <h3>
                    No land records found
                </h3>

                <p>
                    No accessible record matched
                    the current search.
                </p>

            </div>

        `;

        return;
    }


    const isPublic =
        !identity;


    $("landResults").innerHTML =

        lands
            .map(
                land => `

                <article class="record">

                    <div class="record-head">

                        <div>

                            <span class="eyebrow">

                                ${escapeHtml(
                                    land.landId
                                )}

                            </span>


                            <h3>

                                Survey
                                ${escapeHtml(
                                    land.surveyNumber
                                )}

                            </h3>


                            <p class="record-sub">

                                ${escapeHtml(
                                    land.location
                                )}

                            </p>

                        </div>


                        <span class="chip">

                            ${escapeHtml(
                                land.accessType === "LEASED" ? "LEASED" : land.status
                            )}

                        </span>

                    </div>


                    <div class="grid">

                        ${gridValue(
                            "Parcel Area",
                            `${land.parcelArea ?? "-"} ${
                                land.areaUnit ?? ""
                            }`
                        )}


                        ${gridValue(
                            "Land Type",
                            land.landType
                        )}


                        ${gridValue(
                            "Land Use",
                            land.landUseType
                        )}


                        ${gridValue(
                            "Zone",
                            land.zone
                        )}


                        ${gridValue(
                            "Region",
                            regionLabel(
                                land.regionId
                            )
                        )}


                        ${gridValue(
                            "Owner",
                            isPublic
                                ? "Restricted"
                                : land.currentOwnerId ||
                                  "GOVERNMENT"
                        )}


                        ${gridValue(
                            "Ownership",
                            isPublic
                                ? "Restricted"
                                : land.accessType === "LEASED"
                                    ? "Leased access â€” ownership unchanged"
                                    : land.ownershipStatus
                        )}

                        ${
                            land.accessType === "LEASED"
                                ? gridValue("Lease period", `${String(land.leaseStartDate || "").slice(0,10)} to ${String(land.leaseEndDate || "").slice(0,10)}`)
                                : ""
                        }

                        ${
                            land.accessType === "LEASED"
                                ? gridValue("Lease status", land.leaseStatus || "ACTIVE")
                                : ""
                        }


                        ${gridValue(
                            "Origin",
                            land.origin
                        )}


                        ${
                            !isPublic
                                ? gridValue(
                                    "Coordinates",
                                    land.latitude &&
                                    land.longitude
                                        ? `${land.latitude}, ${land.longitude}`
                                        : "-"
                                )
                                : ""
                        }

                    </div>


                    <div class="actions">

                        ${
                            !isPublic
                                ? `

                                    <button
                                        class="btn secondary"
                                        onclick="loadHistoryFor('${escapeHtml(
                                            land.landId
                                        )}')"
                                    >
                                        View History
                                    </button>

                                `
                                : ""
                        }


                        ${
                            identity?.role ===
                                "CITIZEN" &&

                            land.currentOwnerId ===
                                identity.userId

                                ? `

                                    <button
                                        class="btn primary"
                                        onclick="startRequest('${escapeHtml(
                                            land.landId
                                        )}')"
                                    >
                                        Transfer / Modify
                                    </button>

                                `
                                : ""
                        }

                    </div>

                </article>

            `
            )
            .join("");
}


/* =========================================================
   GRID VALUE
   ========================================================= */

function gridValue(
    label,
    value
) {

    return `

        <div>

            <span>
                ${escapeHtml(label)}
            </span>

            <strong>
                ${escapeHtml(value)}
            </strong>

        </div>

    `;
}


/* =========================================================
   FIELD-LEVEL LAND REGISTRATION VALIDATION
   ========================================================= */

function setFieldError(fieldId, message) {
    const field = $(fieldId);
    if (!field) return;

    field.classList.toggle("field-invalid", !!message);
    field.setAttribute("aria-invalid", message ? "true" : "false");

    let errorElement = document.getElementById(`${fieldId}Error`);

    if (!errorElement) {
        errorElement = document.createElement("small");
        errorElement.id = `${fieldId}Error`;
        errorElement.className = "field-error";
        field.insertAdjacentElement("afterend", errorElement);
    }

    errorElement.textContent = message || "";
    errorElement.classList.toggle("hidden", !message);
}

function validateLandRegistrationField(fieldId) {
    const field = $(fieldId);
    if (!field) return true;

    const value = field.value.trim();
    let error = "";

    switch (fieldId) {
        case "registerSurveyNumber":
            if (!value) {
                error = "Survey number is required.";
            } else if (!/^[A-Za-z0-9./-]{1,50}$/.test(value)) {
                error = "Enter a valid survey number. Use letters, numbers, /, . or -.";
            }
            break;

        case "registerParcelArea": {
            const area = Number(value);

            if (!value) {
                error = "Parcel area is required.";
            } else if (!Number.isFinite(area) || area <= 0) {
                error = "Parcel area must be a number greater than zero.";
            }
            break;
        }

        case "registerAreaUnit":
            if (!value) {
                error = "Select an area unit.";
            }
            break;

        case "registerLocation":
            if (!value) {
                error = "Location is required.";
            }
            break;

        case "registerLatitude":
            if (value !== "") {
                const latitude = Number(value);
                if (!Number.isFinite(latitude) ||
                    latitude < -90 || latitude > 90) {
                    error = "Latitude must be between -90 and 90.";
                }
            }
            break;

        case "registerLongitude":
            if (value !== "") {
                const longitude = Number(value);
                if (!Number.isFinite(longitude) ||
                    longitude < -180 || longitude > 180) {
                    error = "Longitude must be between -180 and 180.";
                }
            }
            break;

        case "registerLandType":
            if (!value) {
                error = "Select a land type.";
            }
            break;

        case "registerLandUse":
            if (!value) {
                error = "Land use is required.";
            }
            break;

        case "registerZone":
            if (!value) {
                error = "Zone is required.";
            }
            break;
    }

    setFieldError(fieldId, error);
    return !error;
}

function validateLandRegistrationForm() {
    const fields = [
        "registerSurveyNumber",
        "registerParcelArea",
        "registerAreaUnit",
        "registerLocation",
        "registerLatitude",
        "registerLongitude",
        "registerLandType",
        "registerLandUse",
        "registerZone"
    ];

    return fields
        .map(validateLandRegistrationField)
        .every(Boolean);
}

function setupLandRegistrationValidation() {
    const fields = [
        "registerSurveyNumber",
        "registerParcelArea",
        "registerAreaUnit",
        "registerLocation",
        "registerLatitude",
        "registerLongitude",
        "registerLandType",
        "registerLandUse",
        "registerZone"
    ];

    fields.forEach(fieldId => {
        const field = $(fieldId);
        if (!field) return;

        field.addEventListener("input", () => {
            validateLandRegistrationField(fieldId);
        });

        field.addEventListener("change", () => {
            validateLandRegistrationField(fieldId);
        });

        field.addEventListener("blur", () => {
            validateLandRegistrationField(fieldId);
        });
    });
}

/* ============================================================
   GIS PARCEL MAP â€” FRONTEND
   ============================================================ */

let parcelMap = null;
let parcelDrawnItems = null;
let parcelDrawControl = null;
let parcelGeoJSON = null;

const GIS_MAP_CENTER = [16.45, 80.65];
const GIS_MAP_ZOOM = 9;

// Combined reference extent derived from Krishna and NTR district polygons.
// Coordinates are [latitude, longitude].
const GIS_PROJECT_BOUNDS = [
    [15.709728318, 80.002229526],
    [17.153243803, 81.560592596]
];

const GIS_REGION_LGD = {
    "REGION-01": 510, // Krishna
    "REGION-02": 749  // NTR
};

function fitGISMapToRegion(map, regionId = null) {
    if (!map || typeof L === "undefined") return;

    const features = Array.isArray(map._gisDistrictFeatures)
        ? map._gisDistrictFeatures
        : [];
    const selectedLGD = GIS_REGION_LGD[regionId];
    const selectedFeature = selectedLGD
        ? features.find(feature => Number(feature?.properties?.district_lgd) === selectedLGD)
        : null;
    const isOfficerMap = map === parcelMap && Boolean(identity?.regionId);

    let targetBounds;
    if (isOfficerMap && selectedFeature) {
        // Officer map is centred on, and constrained to, the officer's assigned district.
        targetBounds = L.geoJSON(selectedFeature).getBounds();
    } else if (features.length) {
        // Supervisor gets a close overview of both project districts, not a default single-district zoom.
        targetBounds = L.geoJSON({ type: "FeatureCollection", features }).getBounds();
    } else {
        targetBounds = L.latLngBounds(GIS_PROJECT_BOUNDS);
    }

    if (!targetBounds?.isValid()) return;

    const navigationBounds = isOfficerMap
        ? targetBounds.pad(0.08)
        : targetBounds.pad(0.10);
    map.setMaxBounds(navigationBounds);
    map.options.maxBoundsViscosity = 0.95;

    const minimumZoom = map.getBoundsZoom(targetBounds, false, L.point(18, 18));
    if (Number.isFinite(minimumZoom)) map.setMinZoom(minimumZoom);

    map.invalidateSize();
    map.fitBounds(targetBounds, {
        padding: isOfficerMap ? [20, 20] : [12, 12],
        maxZoom: isOfficerMap ? 12 : 11
    });
}

function applyGISProjectMapLock(map) {
    if (!map || typeof L === "undefined") return;

    // Restrict panning to the combined Krishna + NTR project area.
    // Do not fit/zoom here: district GeoJSON loads asynchronously, and the
    // district-specific fit must happen only after that boundary is available.
    const projectBounds = L.latLngBounds(GIS_PROJECT_BOUNDS);

    map.setMaxBounds(projectBounds.pad(0.12));
    map.options.maxBoundsViscosity = 0.85;
}

const GIS_AREA_TO_SQM = {
    SQ_M: 1,
    SQ_FT: 0.09290304,
    CENT: 40.468564224,
    ACRE: 4046.8564224,
    HECTARE: 10000
};
function convertAreaFromSqm(areaSqm, unit) {
    return areaSqm / (GIS_AREA_TO_SQM[unit] || 1);
}
function formatGISArea(areaSqm, unit) {
    const value = convertAreaFromSqm(areaSqm, unit);
    const digits = unit === "SQ_FT" || unit === "SQ_M" ? 0 : 3;
    return `${value.toLocaleString("en-IN", { maximumFractionDigits: digits })} ${unit}`;
}

let cachedGISZones = [];
let zoneOverlayGroup = null;
let zoneParcelOverlayGroup = null;
let parcelZoneOverlayGroup = null;
let parcelExistingOverlayGroup = null;
let parcelOverlayData = { zones: [], parcels: [] };

async function addGISBaseLayer(map, statusId = "parcelMapStatus") {
    if (!map || typeof L.maplibreGL !== "function") {
        throw new Error("MapLibre Leaflet adapter is unavailable.");
    }

    if (map._gisBaseLayerLoading || map._gisBaseLayer) {
        return map._gisBaseLayer || null;
    }

    map._gisBaseLayerLoading = true;

    const status = document.getElementById(statusId);
    if (status) status.textContent = "Loading clean GIS basemap...";

    try {
        const styleUrl = "https://tiles.openfreemap.org/styles/liberty";

        const response = await fetch(styleUrl, {
            mode: "cors",
            cache: "default"
        });

        if (!response.ok) {
            throw new Error(`Basemap style request failed: HTTP ${response.status}`);
        }

        const style = await response.json();

        if (!style || !Array.isArray(style.layers) || !style.sources) {
            throw new Error("The basemap returned an invalid MapLibre style.");
        }

        // Remove every symbol layer: text labels, road names,
        // place names, POI icons and other symbol-based labels.
        //
        // Also remove non-symbol building, POI and house-number
        // geometry while retaining roads, water and land cover.
        const excludedSourceLayers = new Set([
            "building",
            "building_part",
            "poi",
            "housenumber"
        ]);

        style.layers = style.layers.filter(layer => {
            if (layer.type === "symbol") return false;

            const sourceLayer = String(
                layer["source-layer"] || ""
            ).toLowerCase();

            const layerId = String(layer.id || "").toLowerCase();

            if (excludedSourceLayers.has(sourceLayer)) return false;

            if (
                layerId.includes("building") ||
                layerId.includes("housenumber") ||
                layerId.includes("house-number") ||
                layerId.includes("poi")
            ) {
                return false;
            }

            return true;
        });

        if (!style.layers.length) {
            throw new Error("The filtered basemap contains no drawable layers.");
        }

        // Apply the blue-grey cartographic theme to the existing Liberty style.
        // Keep the provider's source data and road hierarchy; only adjust paint.
        style.layers = style.layers.map(layer => {
            const id = String(layer.id || "").toLowerCase();
            const sourceLayer = String(layer["source-layer"] || "").toLowerCase();
            const paint = { ...(layer.paint || {}) };

            if (layer.type === "background") {
                paint["background-color"] = "#000000";
            } else if (/(water|waterway|river|canal|lake|ocean)/.test(id + " " + sourceLayer)) {
                if (layer.type === "fill") paint["fill-color"] = "#087FA5";
                if (layer.type === "line") paint["line-color"] = "#13B8E6";
            } else if (/(wood|forest|park|grass|vegetation|scrub)/.test(id + " " + sourceLayer)) {
                if (layer.type === "fill") paint["fill-color"] = "#559B78";
                if (layer.type === "line") paint["line-color"] = "#559B78";
            } else if (/(transportation|road|street|highway)/.test(id + " " + sourceLayer)) {
                if (layer.type === "line") {
                    const majorRoad = /(motorway|trunk|primary|major)/.test(id);
                    paint["line-color"] = majorRoad ? "#A8A8A8" : "#555555";
                }
            } else if (/(landcover|landuse|land)/.test(id + " " + sourceLayer)) {
                if (layer.type === "fill") paint["fill-color"] = "#080808";
            }

            return { ...layer, paint };
        });

        const baseLayer = L.maplibreGL({
            style: style,
            interactive: false,
            attributionControl: true
        });

        baseLayer.addTo(map);
        map._gisBaseLayer = baseLayer;

        const maplibreMap = baseLayer.getMaplibreMap();

        maplibreMap.once("load", () => {
            const currentStatus = document.getElementById(statusId);
            if (currentStatus) {
                currentStatus.textContent =
                    "Clean basemap loaded · Roads, water and land · Labels and buildings hidden";
            }
        });

        maplibreMap.on("error", event => {
            console.warn("GIS basemap resource error:", event.error || event);
        });

        return baseLayer;

    } catch (error) {
        console.error("GIS basemap initialization failed:", error);

        if (status) {
            status.textContent =
                `Basemap unavailable: ${error.message}`;
        }

        throw error;

    } finally {
        map._gisBaseLayerLoading = false;
    }
}
function ensureGISMapPanes(map) {
    const panes = [
        ["gisDistrictPane", 350],
        ["gisZonePane", 410],
        ["gisParcelPane", 420],
        ["gisDrawingPane", 450]
    ];
    panes.forEach(([name, zIndex]) => {
        if (!map.getPane(name)) map.createPane(name);
        map.getPane(name).style.zIndex = String(zIndex);
    });
}

// Shared GIS classification palette. Zones use lighter shades; registered
// parcels use darker companion shades for a clear visual hierarchy.
const GIS_LAND_TYPE_COLORS = {
    RESIDENTIAL:  { zone: "#8DBBFF", parcel: "#3B82F6", label: "Residential" },
    INDUSTRIAL:   { zone: "#FFD08A", parcel: "#F59E0B", label: "Industrial" },
    COMMERCIAL:   { zone: "#D2B4FF", parcel: "#A855F7", label: "Commercial" },
    AGRICULTURAL: { zone: "#A7DDB8", parcel: "#16A34A", label: "Agricultural" },
    PRIVATE:      { zone: "#FFB0BE", parcel: "#E11D48", label: "Private / Government" }
};

function normalizeGISLandType(value) {
    const key = String(value || "").trim().toUpperCase().replace(/[\s-]+/g, "_");
    if (["GOVT", "GOVERNMENT", "GOVERNMENT_LAND", "GOVERNMENT_OWNED"].includes(key)) return "PRIVATE";
    if (key === "PRIVATE_LAND") return "PRIVATE";
    if (key === "RESIDENTIAL_LAND") return "RESIDENTIAL";
    if (key === "INDUSTRIAL_LAND") return "INDUSTRIAL";
    if (key === "COMMERCIAL_LAND") return "COMMERCIAL";
    if (key === "AGRICULTURE" || key === "AGRICULTURAL_LAND") return "AGRICULTURAL";
    if (key === "INSTITUTION" || key === "INSTITUTIONAL_LAND") return "INSTITUTIONAL";
    return GIS_LAND_TYPE_COLORS[key] ? key : "PRIVATE";
}

function getGISClassificationColors(value) {
    return GIS_LAND_TYPE_COLORS[normalizeGISLandType(value)];
}

function addGISMapLegend(map) {
    if (map._gisLegendControl) return;
    const legend = L.control({ position: "bottomright" });
    legend.onAdd = () => {
        const div = L.DomUtil.create("div", "gis-map-legend");
        const officerView = Boolean(identity?.regionId) && String(identity?.role || "").toUpperCase().includes("OFFICER");
        const visibleTypes = officerView
            ? ["RESIDENTIAL", "INDUSTRIAL", "COMMERCIAL", "AGRICULTURAL"]
            : ["RESIDENTIAL", "INDUSTRIAL", "COMMERCIAL", "AGRICULTURAL", "PRIVATE"];
        const classificationRows = visibleTypes.map(key => {
            const colors = GIS_LAND_TYPE_COLORS[key];
            const zoneLabel = key === "PRIVATE" ? "Private / Government zone" : `${colors.label} zone`;
            return `<div class="gis-legend-classification"><span class="gis-legend-swatch" style="--gis-swatch:${colors.zone}"></span>${zoneLabel}<span class="gis-legend-parcel-dot" style="--gis-swatch:${colors.parcel}"></span><span>parcel</span></div>`;
        }).join("");
        const districtRows = officerView
            ? (identity.regionId === "REGION-01"
                ? '<div><span class="gis-legend-swatch gis-legend-district gis-legend-district-krishna"></span> Krishna boundary</div>'
                : '<div><span class="gis-legend-swatch gis-legend-district gis-legend-district-ntr"></span> NTR boundary</div>')
            : '<div><span class="gis-legend-swatch gis-legend-district gis-legend-district-krishna"></span> Krishna boundary</div><div><span class="gis-legend-swatch gis-legend-district gis-legend-district-ntr"></span> NTR boundary</div>';
        div.innerHTML = `
            <div class="gis-map-legend-title">Land classification</div>
            ${districtRows}
            ${classificationRows}
            <small>Zone: lighter tint · Parcel: solid classification colour</small>`;
        L.DomEvent.disableClickPropagation(div);
        return div;
    };
    legend.addTo(map);
    map._gisLegendControl = legend;
}

async function addGISDistrictBoundary(map, regionId = null) {
    ensureGISMapPanes(map);
    if (map._gisDistrictBoundaryLayer && map._gisDistrictBoundaryRegionId === (regionId || null)) {
        map._gisDistrictBoundaryLayer.addTo(map);
        return true;
    }
    if (map._gisDistrictBoundaryLayer) {
        map.removeLayer(map._gisDistrictBoundaryLayer);
        map._gisDistrictBoundaryLayer = null;
    }
    if (map._gisDistrictBoundaryAttempted && !map._gisDistrictFeatures) return false;
    map._gisDistrictBoundaryAttempted = true;

    // Add the verified WGS84 district GeoJSON at:
    // frontend/data/gis/districts.geojson
    // The layer is deliberately separate from Leaflet.Draw and cannot be edited.
    try {
        const response = await fetch("./data/gis/districts.geojson", { cache: "no-cache" });
        if (!response.ok) return false;
        const data = map._gisDistrictFeatures
            ? { type: "FeatureCollection", features: map._gisDistrictFeatures }
            : await response.json();

map._gisDistrictFeatures =
    data.type === "FeatureCollection"
        ? data.features
        : data.type === "Feature"
            ? [data]
            : [{
                type: "Feature",
                properties: {},
                geometry: data
            }];
        if (!data || !["Feature", "FeatureCollection", "Polygon", "MultiPolygon"].includes(data.type)) {
            throw new Error("District boundary file is not valid GeoJSON.");
        }
        const assignedLGD = GIS_REGION_LGD[regionId];
        const visibleDistrictData = assignedLGD
            ? { type: "FeatureCollection", features: map._gisDistrictFeatures.filter(feature => Number(feature?.properties?.district_lgd) === assignedLGD) }
            : data;
        map._gisDistrictBoundaryLayer = L.geoJSON(visibleDistrictData, {
            pane: "gisDistrictPane",
            interactive: false,
            bubblingMouseEvents: false,
            style: feature => {
                const lgd = Number(feature?.properties?.district_lgd);

                // Krishna and NTR use distinct boundary colours for easy identification.
                const colors = lgd === 510
                    ? { border: "#22D3EE", fill: "#0E7490" }   // Krishna: cyan
                    : { border: "#F5B942", fill: "#92400E" }; // NTR: amber

                return {
                    color: colors.border,
                    weight: 2.8,
                    opacity: 1,
                    fillColor: colors.fill,
                    fillOpacity: 0.18,
                    dashArray: "7 4",
                    lineCap: "round",
                    lineJoin: "round"
                };
            },
            onEachFeature: (feature, layer) => {
                const name = feature?.properties?.district_name || "District";
                const featureLGD = Number(feature?.properties?.district_lgd);
                const districtClass = featureLGD === 510 ? "gis-district-label-krishna" : "gis-district-label-ntr";

                layer.bindTooltip(name, {
                    permanent: true,
                    direction: "center",
                    className: `gis-district-label ${districtClass}`,
                    opacity: 1
                });
            }
        }).addTo(map);
        map._gisDistrictBoundaryRegionId = regionId || null;
        map._gisDistrictBoundaryAttempted = true;
        return true;
    } catch (error) {
        console.warn("Read-only district boundary layer unavailable:", error.message);
        return false;
    }
}

function parseMapGeometry(value) {
    if (!value) return null;
    try {
        const parsed = typeof value === "string" ? JSON.parse(value) : value;
        if (!parsed) return null;
        return parsed.type === "Feature" ? parsed : { type: "Feature", properties: {}, geometry: parsed };
    } catch (_) { return null; }
}

function fitMapToFeatures(map, features, fallbackCenter = GIS_MAP_CENTER) {
    const valid = features.filter(Boolean);
    if (!valid.length) {
        map.setView(fallbackCenter, GIS_MAP_ZOOM);
        return;
    }
    const layer = L.geoJSON({ type: "FeatureCollection", features: valid });
    const bounds = layer.getBounds();
    if (bounds.isValid()) map.fitBounds(bounds, { padding: [24, 24], maxZoom: 15 });
}

async function loadGISZones(force = false) {
    if (!force && cachedGISZones.length) return cachedGISZones;
    const result = await api("/gis/zones");
    cachedGISZones = extractArray(result);
    return cachedGISZones;
}

async function fetchGISMapData(regionId) {
    const query = regionId ? `?regionId=${encodeURIComponent(regionId)}` : "";
    const result = await api(`/gis/map-data${query}`);
    return result.data || { zones: [], parcels: [] };
}

function drawSupervisorGISOverlays(regionId) {
    if (!zoneMap) return Promise.resolve();
    return fetchGISMapData(regionId).then(async data => {
        ensureGISMapPanes(zoneMap);
        await addGISDistrictBoundary(zoneMap);

        if (zoneOverlayGroup) zoneMap.removeLayer(zoneOverlayGroup);
        if (zoneParcelOverlayGroup) zoneMap.removeLayer(zoneParcelOverlayGroup);
        zoneOverlayGroup = L.featureGroup();
        zoneParcelOverlayGroup = L.featureGroup();

        (data.zones || []).forEach((zone, index) => {
            if (!zone.geojson) return;
            const colors = getGISClassificationColors(zone.allowedLandType);
            const color = colors.zone;
            L.geoJSON(zone.geojson, {
                pane: "gisZonePane",
                style: {
                    color,
                    weight: 3,
                    opacity: 1,
                    fillColor: color,
                    fillOpacity: 0.16,
                    lineCap: "round",
                    lineJoin: "round"
                }
            }).bindTooltip(
                `<strong>${escapeHtml(zone.zoneName || "Active zone")}</strong><br>${escapeHtml(regionLabel(zone.regionId))}<br>${escapeHtml(zone.allowedLandType || "")}`,
                { sticky: true }
            ).addTo(zoneOverlayGroup);
        });

        (data.parcels || []).forEach(feature => {
            const layer = L.geoJSON(feature, {
                pane: "gisParcelPane",
                style: (() => {
                    const colors = getGISClassificationColors(feature.properties?.landType);
                    return { color: colors.zone, weight: 2.2, opacity: 1, fillColor: colors.parcel, fillOpacity: 1, lineCap: "round", lineJoin: "round" };
                })(),
                pointToLayer: (_feature, latlng) => L.circleMarker(latlng, {
                    radius: 7,
                    color: getGISClassificationColors(feature.properties?.landType).zone,
                    weight: 2,
                    fillColor: getGISClassificationColors(feature.properties?.landType).parcel,
                    fillOpacity: 0.98
                })
            });
            const p = feature.properties || {};
            layer.bindTooltip(
                `<strong>${escapeHtml(p.landId || "Registered parcel")}</strong><br>Survey: ${escapeHtml(p.surveyNumber || "â€”")}<br>Zone: ${escapeHtml((data.zones || []).find(z => z.zoneId === p.zoneId)?.zoneName || p.zoneId || "â€”")}<br>Status: ${escapeHtml(p.status || "â€”")}`,
                { sticky: true }
            );
            layer.addTo(zoneParcelOverlayGroup);
        });

        zoneOverlayGroup.addTo(zoneMap);
        zoneParcelOverlayGroup.addTo(zoneMap);
        addGISMapLegend(zoneMap);

        // Supervisor retains a close overview of both districts; selected region
        // controls where zone geometry is permitted, not which districts are visible.
        fitGISMapToRegion(zoneMap, null);

        const counts = data.counts || {};
        const missing = counts.parcelsWithoutGeometry || 0;
        if ($("zoneMapStatus")) {
            $("zoneMapStatus").textContent =
                `${counts.activeZones ?? (data.zones || []).length} active zone(s) Â· ` +
                `${counts.visibleParcels ?? (data.parcels || []).length} visible parcel(s)` +
                (missing ? ` Â· ${missing} parcel(s) need map geometry/coordinates` : "") +
                (mapHasDistrictBoundary(zoneMap) ? " Â· district boundary locked" : " Â· district boundary data not installed");
        }
    }).catch(error => {
        console.error("GIS overlay loading failed:", error);
        if ($("zoneMapStatus")) $("zoneMapStatus").textContent = `GIS overlays unavailable: ${error.message}`;
    });
}

function mapHasDistrictBoundary(map) {
    return Boolean(map && map._gisDistrictBoundaryLayer);
}

async function drawParcelGISOverlays(regionId, selectedZoneId = null) {
    if (!parcelMap) return;
    try {
        const data = await fetchGISMapData(regionId);
        parcelOverlayData = data;
        ensureGISMapPanes(parcelMap);
        await addGISDistrictBoundary(parcelMap, identity?.regionId || null);

        if (parcelZoneOverlayGroup) parcelMap.removeLayer(parcelZoneOverlayGroup);
        if (parcelExistingOverlayGroup) parcelMap.removeLayer(parcelExistingOverlayGroup);
        parcelZoneOverlayGroup = L.featureGroup();
        parcelExistingOverlayGroup = L.featureGroup();

        // Show every active zone returned for the officer's assigned region.
        // Selecting a zone highlights it but does not hide neighbouring zones.
        (data.zones || []).forEach((zone, index) => {
            if (!zone.geojson) return;
            const colors = getGISClassificationColors(zone.allowedLandType);
            const selected = Boolean(selectedZoneId && zone.zoneId === selectedZoneId);
            L.geoJSON(zone.geojson, {
                pane: "gisZonePane",
                style: {
                    color: selected ? "#FFFFFF" : colors.zone,
                    weight: selected ? 4 : 2.5,
                    opacity: 1,
                    fillColor: colors.zone,
                    fillOpacity: selected ? 0.24 : 0.14,
                    dashArray: selected ? null : "7 4"
                }
            }).bindTooltip(
                `<strong>${escapeHtml(zone.zoneName || "Active zone")}</strong><br>${escapeHtml(regionLabel(zone.regionId))}`,
                { sticky: true }
            ).addTo(parcelZoneOverlayGroup);
        });

        (data.parcels || []).forEach(feature => {
            const p = feature.properties || {};
            L.geoJSON(feature, {
                pane: "gisParcelPane",
                style: (() => {
                    const colors = getGISClassificationColors(p.landType);
                    return { color: colors.zone, weight: 2.4, fillColor: colors.parcel, fillOpacity: 1 };
                })(),
                pointToLayer: (_feature, latlng) => {
                    const colors = getGISClassificationColors(p.landType);
                    return L.circleMarker(latlng, { radius: 7, color: colors.zone, weight: 2, fillColor: colors.parcel, fillOpacity: 1 });
                }
            }).bindTooltip(
                `<strong>${escapeHtml(p.landId || "Registered parcel")}</strong><br>Survey: ${escapeHtml(p.surveyNumber || "â€”")}<br>Status: ${escapeHtml(p.status || "â€”")}`,
                { sticky: true }
            ).addTo(parcelExistingOverlayGroup);
        });

        parcelZoneOverlayGroup.addTo(parcelMap);
        parcelExistingOverlayGroup.addTo(parcelMap);
        addGISMapLegend(parcelMap);

        const selectedZone = (data.zones || []).find(z => z.zoneId === selectedZoneId);
        const features = selectedZone
            ? [parseMapGeometry(selectedZone.geojson)]
            : [...(data.zones || []).map(z => parseMapGeometry(z.geojson))];
        if (selectedZoneId && selectedZone) {
            fitMapToFeatures(parcelMap, features, [16.45, 80.65]);
        } else {
            fitGISMapToRegion(parcelMap, identity?.regionId || null);
        }

        const counts = data.counts || {};
        const missing = counts.parcelsWithoutGeometry || 0;
        if ($("parcelMapStatus")) {
            $("parcelMapStatus").textContent =
                `${counts.activeZones ?? (data.zones || []).length} active zone(s) Â· ` +
                `${counts.visibleParcels ?? (data.parcels || []).length} visible parcel(s)` +
                (missing ? ` Â· ${missing} parcel(s) need map geometry/coordinates` : "") +
                (mapHasDistrictBoundary(parcelMap) ? " Â· district boundary locked" : " Â· district boundary data not installed");
        }
    } catch (error) {
        console.error("Parcel GIS overlays failed:", error);
        if ($("parcelMapStatus")) $("parcelMapStatus").textContent = `Map overlays unavailable: ${error.message}`;
    }
}

function populateParcelZoneSelect(zones) {
    const select = $("registerZoneId");
    if (!select) return;
    const current = select.value;
    const allowed = zones.filter(z => z.status === "ACTIVE");
    select.innerHTML = '<option value="">Select an available zone</option>' +
        allowed.map(z => `<option value="${escapeHtml(z.zoneId)}" data-name="${escapeHtml(z.zoneName)}" data-region="${escapeHtml(z.regionId)}" data-land-type="${escapeHtml(z.allowedLandType)}" data-min-parcel-area="${Number(z.minParcelAreaSqm || 0)}" data-max-parcel-area="${Number(z.maxParcelAreaSqm || 0)}">${escapeHtml(z.zoneName)} Â· ${escapeHtml(regionLabel(z.regionId))} Â· ${escapeHtml(z.allowedLandType)}</option>`).join("");
    if (allowed.some(z => z.zoneId === current)) select.value = current;
    select.onchange = () => {
        const option = select.selectedOptions[0];
        if (!option || !option.value) return;
        $("registerZone").value = option.dataset.name || option.value;
        $("registerRegion").value = regionLabel(option.dataset.region);
        const type = option.dataset.landType;
        if (type && $("registerLandType")) $("registerLandType").value = type;
        const landUses = {
            RESIDENTIAL: ["HOUSING", "APARTMENT", "RESIDENTIAL_PLOT"],
            COMMERCIAL: ["RETAIL", "OFFICE", "COMMERCIAL_COMPLEX"],
            INDUSTRIAL: ["WAREHOUSE", "LIGHT_MANUFACTURING", "INDUSTRIAL_PLOT"],
            AGRICULTURAL: ["CROP_FARMING", "ORCHARD", "AGRI_PLOT"],
            PRIVATE: ["PRIVATE_ESTATE", "RESTRICTED_HOLDING"]
        };
        const useSelect = $("registerLandUse");
        if (useSelect) {
            useSelect.innerHTML = '<option value="">Select permitted land use</option>' +
                (landUses[type] || []).map(use => `<option value="${use}">${use.replaceAll("_", " ")}</option>`).join("");
        }
        const zone = cachedGISZones.find(z => z.zoneId === option.value);
        if (zone) {
            const drawnAreaSqm = parcelGeoJSON && typeof turf !== "undefined"
                ? turf.area(parcelGeoJSON)
                : null;
            updateParcelAreaLimits(zone, drawnAreaSqm);
        }
        if (zone && parcelMap) {
            drawParcelGISOverlays(option.dataset.region, option.value);
        }
        updateParcelDerivedFields();
    };
}

function initializeParcelMap() {
    const mapElement = document.getElementById("parcelMap");
    if (!mapElement || typeof L === "undefined") {
        notify("GIS map library could not be loaded. Check the Leaflet CDN connection.", "error");
        return;
    }
    if (parcelMap) {
        setTimeout(() => parcelMap.invalidateSize(), 100);
        return;
    }

    parcelMap = L.map("parcelMap", { preferCanvas: true, zoomControl: true }).setView(GIS_MAP_CENTER, GIS_MAP_ZOOM);
    applyGISProjectMapLock(parcelMap, identity?.regionId || null);
    // The registration panel can be revealed after the map is initialized.
    // Observe its actual rendered size so Region-01 and Region-02 receive
    // identical full-width Leaflet layout instead of a stale half-width canvas.
    if (typeof ResizeObserver !== "undefined" && !parcelMap._gisResizeObserver) {
        const mapElement = document.getElementById("parcelMap");
        if (mapElement) {
            parcelMap._gisResizeObserver = new ResizeObserver(() => {
                parcelMap.invalidateSize({ pan: false });
            });
            parcelMap._gisResizeObserver.observe(mapElement);
        }
    }
    ensureGISMapPanes(parcelMap);
    addGISBaseLayer(parcelMap, "parcelMapStatus");
    addGISDistrictBoundary(parcelMap, identity?.regionId || null);

    parcelDrawnItems = new L.FeatureGroup();
    parcelMap.addLayer(parcelDrawnItems);

    parcelDrawControl = new L.Control.Draw({
        draw: {
            polygon: {
                allowIntersection: false,
                showArea: true,
                shapeOptions: { pane: "gisDrawingPane", color: "#1769aa", weight: 3, fillOpacity: 0.18 }
            },
            rectangle: false, circle: false, circlemarker: false,
            marker: false, polyline: false
        },
        edit: { featureGroup: parcelDrawnItems, remove: true }
    });
    parcelMap.addControl(parcelDrawControl);

    parcelMap.on(L.Draw.Event.CREATED, event => {
        parcelDrawnItems.clearLayers();
        parcelDrawnItems.addLayer(event.layer);
        updateParcelGeometry();
    });
    parcelMap.on(L.Draw.Event.EDITED, updateParcelGeometry);
    parcelMap.on(L.Draw.Event.DELETED, clearParcelGeometry);
    $("clearParcelMap")?.addEventListener("click", clearParcelMap);
    $("registerAreaUnit")?.addEventListener("change", () => {
        if (parcelGeoJSON && typeof turf !== "undefined") {
            updateParcelAreaLimits(null, turf.area(parcelGeoJSON));
        } else {
            updateParcelAreaLimits();
        }
    });

    setTimeout(() => parcelMap.invalidateSize(), 150);
}

function updateParcelAreaLimits(zone = null, areaSqm = null) {
    const selectedZone = zone || cachedGISZones.find(
        item => item.zoneId === $("registerZoneId")?.value
    );
    const display = $("parcelAreaLimits");
    if (!display) return;

    if (!selectedZone) {
        display.textContent = "Select a GIS zone to view its minimum and maximum parcel area.";
        return;
    }

    const unit = $("registerAreaUnit")?.value || "SQ_FT";
    const minArea = Number(selectedZone.minParcelAreaSqm || 0);
    const maxArea = Number(selectedZone.maxParcelAreaSqm || 0);
    const minText = minArea > 0 ? formatGISArea(minArea, unit) : "No minimum configured";
    const maxText = maxArea > 0 ? formatGISArea(maxArea, unit) : "No maximum configured";
    const rangeText = `Allowed parcel size: ${minText} – ${maxText}`;

    if (!Number.isFinite(areaSqm)) {
        display.textContent = rangeText;
        return;
    }

    if (minArea > 0 && areaSqm < minArea) {
        display.textContent = `${rangeText}. Current drawing is below the minimum (${formatGISArea(areaSqm, unit)}).`;
        return;
    }
    if (maxArea > 0 && areaSqm > maxArea) {
        display.textContent = `${rangeText}. Current drawing exceeds the maximum (${formatGISArea(areaSqm, unit)}).`;
        return;
    }

    display.textContent = `${rangeText}. Current drawing is within the configured limits (${formatGISArea(areaSqm, unit)}).`;
}

function getParcelAreaLimitError(areaSqm) {
    const zone = cachedGISZones.find(
        item => item.zoneId === $("registerZoneId")?.value
    );
    if (!zone || !Number.isFinite(areaSqm)) return "";
    const minArea = Number(zone.minParcelAreaSqm || 0);
    const maxArea = Number(zone.maxParcelAreaSqm || 0);

    if (minArea > 0 && areaSqm < minArea) {
        return `Parcel is below the zone minimum of ${formatGISArea(minArea, $("registerAreaUnit")?.value || "SQ_FT")}.`;
    }
    if (maxArea > 0 && areaSqm > maxArea) {
        return `Parcel exceeds the zone maximum of ${formatGISArea(maxArea, $("registerAreaUnit")?.value || "SQ_FT")}.`;
    }
    return "";
}

function updateParcelDerivedFields() {
    if (!parcelGeoJSON || typeof turf === "undefined") return;
    const center = turf.centroid(parcelGeoJSON);
    const [lng, lat] = center.geometry.coordinates;
    const zoneOption = $("registerZoneId")?.selectedOptions?.[0];
    const regionId = zoneOption?.dataset?.region || identity?.regionId;
    const zoneName = zoneOption?.dataset?.name || $("registerZone")?.value || "";
    const district = regionId ? regionLabel(regionId) : "";
    const area = turf.area(parcelGeoJSON);

    const areaUnit = $("registerAreaUnit")?.value || "SQ_FT";
    const displayArea = convertAreaFromSqm(area, areaUnit);
    $("gisCalculatedArea").textContent = formatGISArea(area, areaUnit);
    $("gisCentroidLat").textContent = lat.toFixed(7);
    $("gisCentroidLng").textContent = lng.toFixed(7);
    if ($("registerParcelArea")) $("registerParcelArea").value = String(Math.max(1, Math.round(displayArea)));
    if ($("registerLatitude")) $("registerLatitude").value = lat.toFixed(7);
    if ($("registerLongitude")) $("registerLongitude").value = lng.toFixed(7);
    if ($("registerRegion")) $("registerRegion").value = district;
    if ($("registerLocation") && zoneName && district) {
        $("registerLocation").value = `${zoneName}, ${district}, Andhra Pradesh`;
    }
}

function updateParcelGeometry() {
    if (!parcelDrawnItems || parcelDrawnItems.getLayers().length === 0) {
        clearParcelGeometry();
        return;
    }
    const layer = parcelDrawnItems.getLayers()[0];
    parcelGeoJSON = layer.toGeoJSON();
    $("registerParcelGeoJSON").value = JSON.stringify(parcelGeoJSON);
    if (typeof turf !== "undefined") {
        const area = turf.area(parcelGeoJSON);
        const unit = $("registerAreaUnit")?.value || "SQ_FT";
        $("gisCalculatedArea").textContent = formatGISArea(area, unit);
        updateParcelDerivedFields();
        updateParcelAreaLimits(null, area);
    } else {
        $("gisCalculatedArea").textContent = "Pending server calculation";
    }
    const areaLimitError = typeof turf !== "undefined"
        ? getParcelAreaLimitError(turf.area(parcelGeoJSON))
        : "";
    $("parcelMapStatus").textContent = areaLimitError
        ? `Area limit warning: ${areaLimitError}`
        : "Parcel boundary drawn — spatial validation required before registration";
}

function clearParcelGeometry() {
    parcelGeoJSON = null;
    if ($("registerParcelGeoJSON")) $("registerParcelGeoJSON").value = "";
    if ($("gisCalculatedArea")) $("gisCalculatedArea").textContent = "â€”";
    if ($("gisCentroidLat")) $("gisCentroidLat").textContent = "â€”";
    if ($("gisCentroidLng")) $("gisCentroidLng").textContent = "â€”";
    if ($("registerParcelArea")) $("registerParcelArea").value = "";
    if ($("registerLatitude")) $("registerLatitude").value = "";
    if ($("registerLongitude")) $("registerLongitude").value = "";
    if ($("parcelMapStatus")) $("parcelMapStatus").textContent = "No parcel boundary drawn";
    updateParcelAreaLimits();
}

function clearParcelMap() {
    parcelDrawnItems?.clearLayers();
    clearParcelGeometry();
}

/* =========================================================
   REGISTER LAND
   ========================================================= */

async function openRegister() {
    if (identity?.role !== "LAND_ADMIN_OFFICER") {
        notify("Officer access required.", "error");
        return;
    }
    $("registerRegion").value = regionLabel(identity.regionId);
    show("registerLandPanel");
    try {
        const zones = await loadGISZones(true);
        const regionalZones = zones.filter(z => z.regionId === identity.regionId && z.status === "ACTIVE");
        populateParcelZoneSelect(regionalZones);
        if (!regionalZones.length) {
            notify("No active GIS zone exists in your region. Ask the supervisor to create a zone first.", "warning");
        }
    } catch (error) {
        notify(`Unable to load GIS zones: ${error.message}`, "error");
    }
    initializeParcelMap();
    await drawParcelGISOverlays(identity.regionId, null);
    setTimeout(() => parcelMap?.invalidateSize(), 200);
}


async function registerLand(event) {

    event.preventDefault();
    
if (!$("registerZoneId")?.value || !$("registerParcelGeoJSON")?.value) {
        notify("Select a supervisor-created zone and draw the parcel boundary before registration.", "error");
        return;
    }

    if (!validateLandRegistrationForm()) {
        notify(
            "Please correct the highlighted fields before registering land.",
            "error"
        );
        return;
    }

    const drawnParcelAreaSqm = typeof turf !== "undefined"
        ? turf.area(JSON.parse($("registerParcelGeoJSON").value))
        : NaN;
    const parcelAreaLimitError = getParcelAreaLimitError(drawnParcelAreaSqm);
    if (parcelAreaLimitError) {
        notify(parcelAreaLimitError, "error");
        return;
    }

    try {

        const payload = {

            surveyNumber:
                $("registerSurveyNumber")
                    .value
                    .trim(),

            parcelArea:
                Number(
                    $("registerParcelArea")
                        .value
                ),

            areaUnit:
                $("registerAreaUnit")
                    .value,

            location:
                $("registerLocation")
                    .value
                    .trim(),

            latitude:
                $("registerLatitude")
                    .value
                    ? Number(
                        $("registerLatitude")
                            .value
                    )
                    : null,

            longitude:
                $("registerLongitude")
                    .value
                    ? Number(
                        $("registerLongitude")
                            .value
                    )
                    : null,

            landType:
                $("registerLandType")
                    .value,

            landUseType:
                $("registerLandUse")
                    .value
                    .trim(),

            zone:
                $("registerZone")
                    .value
                    .trim(),

            zoneId:
                $("registerZoneId").value,

            geojson:
                $("registerParcelGeoJSON").value,

            /*
             * IMPORTANT:
             * Send the actual region ID to the backend.
             * The UI only displays the human-readable label.
             */

            regionId:
                identity.regionId,

            createdBy:
                identity.userId,

            origin:
                "AUTHORITY"
        };


        const result =
            await api(
                "/lands",
                {
                    method:
                        "POST",

                    body:
                        JSON.stringify(
                            payload
                        )
                }
            );


        hide(
            "registerLandPanel"
        );


        event.target.reset();


        notify(
            `Land ${
                extractData(result)?.landId ||
                "record"
            } registered successfully.`,
            "success"
        );


        await loadAllLands();

        await loadDashboard();


    } catch (error) {

        notify(
            error.message,
            "error"
        );
    }
}


/* =========================================================
   CITIZENS
   ========================================================= */

async function loadCitizens() {

    const result =
        await api(
            "/users/citizens"
        );


    citizens =
        extractArray(
            result
        );


    return citizens;
}


/* =========================================================
   GOVERNMENT LAND ALLOCATION
   ========================================================= */

async function openAllocation() {

    if (
        identity?.role !==
        "LAND_ADMIN_OFFICER"
    ) {

        notify(
            "Officer access required.",
            "error"
        );

        return;
    }


    try {

        const list =
            await loadCitizens();


        const select =
            $("allocationCitizenId");


        select.innerHTML = `

            <option value="">
                Select Citizen
            </option>

        `;


        list.forEach(
            citizen => {

                select.insertAdjacentHTML(
                    "beforeend",

                    `

                    <option
                        value="${escapeHtml(
                            citizen.userId
                        )}"
                    >

                        ${escapeHtml(
                            citizen.userId
                        )}

                        Â·

                        ${escapeHtml(
                            citizen.name
                        )}

                    </option>

                    `
                );
            }
        );


        show(
            "allocationPanel"
        );


    } catch (error) {

        notify(
            error.message,
            "error"
        );
    }
}


async function allocateLand(event) {

    event.preventDefault();


    try {

        const payload = {

            landId:
                $("allocationLandId")
                    .value
                    .trim(),

            citizenId:
                $("allocationCitizenId")
                    .value,

            officerId:
                identity.userId,

            regionId:
                identity.regionId,

            reason:
                $("allocationReason")
                    .value
                    .trim()
        };


                const result = await api(
            "/allocations",
            {
                method: "POST",

                body: JSON.stringify(payload)
            }
        );

        const data = extractData(result);


        hide(
            "allocationPanel"
        );


        event.target.reset();


                if (data?.document) {

            notify(
                "Land allocated successfully and final allocation document generated.",
                "success"
            );

        } else if (data?.documentError) {

            notify(
                "Land allocation completed, but the final PDF failed. Do not allocate again. Document recovery is required.",
                "warning"
            );

        } else {

            notify(
                "Land allocation completed, but document generation was not confirmed.",
                "warning"
            );

        }


        await loadAllLands();

        await loadDashboard();


    } catch (error) {

        notify(
            error.message,
            "error"
        );
    }
}
/* =========================================================
   REQUEST FORM
   ========================================================= */

function configureRequestForm() {

    const typeSelect =
        $("requestType");

    if (!typeSelect) {
        return;
    }


    typeSelect.onchange =
        handleRequestTypeChange;


    handleRequestTypeChange();
}


function handleRequestTypeChange() {

    const type =
        $("requestType")?.value;


    const buyerField =
        $("requestBuyerField");


    const areaField =
        $("requestAreaField");


    const landUseField =
        $("requestLandUseField");


    const landTypeField =
        $("requestLandTypeField");


    const detailsField =
        $("requestDetailsField");


    /*
     * Hide every conditional field first.
     */

    [
        buyerField,
        areaField,
        landUseField,
        landTypeField
    ]
        .forEach(
            element => {

                element
                    ?.classList
                    .add("hidden");

            }
        );


    /*
     * Ownership transfer
     */

    if (
        type ===
        "OWNERSHIP_TRANSFER"
    ) {

        buyerField
            ?.classList
            .remove("hidden");

        loadCitizens()
            .then(
                populateBuyerSelect
            )
            .catch(
                error =>
                    console.warn(
                        "Unable to load buyers:",
                        error.message
                    )
            );
    }


    /*
     * Area modification
     */

    if (
        type ===
        "AREA_MODIFICATION"
    ) {

        areaField
            ?.classList
            .remove("hidden");
    }


    /*
     * Land-use modification
     */

    if (
        type ===
        "LAND_USE_MODIFICATION"
    ) {

        landUseField
            ?.classList
            .remove("hidden");
    }


    /*
     * Land-type modification
     */

    if (
        type ===
        "LAND_TYPE_MODIFICATION"
    ) {

        landTypeField
            ?.classList
            .remove("hidden");
    }


    if (detailsField) {

        detailsField
            .querySelector("textarea")
            ?.setAttribute(
                "placeholder",
                requestDetailsPlaceholder(type)
            );
    }
}


function requestDetailsPlaceholder(type) {

    switch (type) {

        case "OWNERSHIP_TRANSFER":

            return "Enter transfer reason or transaction details.";

        case "AREA_MODIFICATION":

            return "Explain the reason for the area/dimension modification.";

        case "LAND_USE_MODIFICATION":

            return "Explain the proposed change in land use.";

        case "LAND_TYPE_MODIFICATION":

            return "Explain the proposed change in land type.";

        case "OTHER_MODIFICATION":

            return "Describe the requested land-record modification.";

        default:

            return "Provide the reason and supporting details.";
    }
}


function populateBuyerSelect(list) {

    const select =
        $("requestBuyerId");


    if (!select) {
        return;
    }


    select.innerHTML = `

        <option value="">
            Select Buyer
        </option>

    `;


    list
        .filter(
            citizen =>
                citizen.userId !==
                identity?.userId
        )
        .forEach(
            citizen => {

                select.insertAdjacentHTML(
                    "beforeend",

                    `

                    <option
                        value="${escapeHtml(
                            citizen.userId
                        )}"
                    >

                        ${escapeHtml(
                            citizen.userId
                        )}

                        Â·

                        ${escapeHtml(
                            citizen.name
                        )}

                    </option>

                    `
                );
            }
        );
}


/* =========================================================
   START REQUEST
   ========================================================= */

async function startRequest(
    landId
) {

    if (
        identity?.role !==
        "CITIZEN"
    ) {

        notify(
            "Only citizens can create land requests.",
            "error"
        );

        return;
    }


    const land =
        currentLands.find(
            item =>
                item.landId ===
                landId
        );


    if (!land) {

        try {

            const result =
                await api(
                    `/lands/${encodeURIComponent(
                        landId
                    )}`
                );


            const fetchedLand =
                extractData(
                    result
                );


            if (fetchedLand) {

                currentLands.push(
                    fetchedLand
                );
            }

        } catch (error) {

            notify(
                error.message,
                "error"
            );

            return;
        }
    }


    const selectedLand =
        currentLands.find(
            item =>
                item.landId ===
                landId
        );


    if (
        !selectedLand
    ) {

        notify(
            "Land record could not be loaded.",
            "error"
        );

        return;
    }


    if (
        selectedLand.currentOwnerId !==
        identity.userId
    ) {

        notify(
            "You can only modify land registered to your account.",
            "error"
        );

        return;
    }


    if (
        selectedLand.ownerType ===
        "GOVERNMENT"
    ) {

        notify(
            "Government-owned land cannot be transferred or modified by a citizen.",
            "error"
        );

        return;
    }


    const landInput =
        $("requestLandId");


    if (landInput) {

        landInput.value =
            selectedLand.landId;
    }


    const typeSelect =
        $("requestType");


    if (typeSelect) {

        typeSelect.value =
            "OWNERSHIP_TRANSFER";

        handleRequestTypeChange();
    }


    const areaInput =
        $("requestNewArea");


    if (areaInput) {

        areaInput.value =
            selectedLand.parcelArea || "";
    }


    const landUseInput =
        $("requestNewLandUse");


    if (landUseInput) {

        landUseInput.value =
            selectedLand.landUseType || "";
    }


    const landTypeInput =
        $("requestNewLandType");


    if (landTypeInput) {

        landTypeInput.value =
            selectedLand.landType || "";
    }


    showPage("requests");

/*
 * Open the citizen request form automatically
 * when the citizen starts a request from a land record.
 */
show("requestPanel");

document
    .getElementById(
        "requestPanel"
    )
    ?.scrollIntoView({
        behavior: "smooth",
        block: "start"
    });
}


/* =========================================================
   CREATE REQUEST
   ========================================================= */

async function createLandRequest(
    event
) {

    event.preventDefault();


    if (
        identity?.role !==
        "CITIZEN"
    ) {

        notify(
            "Only citizens can create requests.",
            "error"
        );

        return;
    }


    const type =
        $("requestType")
            ?.value;


    const landId =
        $("requestLandId")
            ?.value
            .trim();


    if (!landId) {

        notify(
            "Select a land record first.",
            "error"
        );

        return;
    }


    const payload = {

        landId,

        requestType:
            type,

        requesterId:
            identity.userId,

        buyerId:
            type === "OWNERSHIP_TRANSFER"
                ? $("requestBuyerId")?.value ||
                  null
                : null,

        requestedArea:
            type === "AREA_MODIFICATION"
                ? Number(
                    $("requestNewArea")
                        ?.value
                )
                : null,

        requestedLandUse:
            type === "LAND_USE_MODIFICATION"
                ? $("requestNewLandUse")
                    ?.value
                    .trim()
                : null,

        requestedLandType:
            type === "LAND_TYPE_MODIFICATION"
                ? $("requestNewLandType")
                    ?.value
                    .trim()
                : null,

        details:
            $("requestDetails")
                ?.value
                .trim() || "",

        reason:
            $("requestDetails")
                ?.value
                .trim() || ""
    };


    try {

        const result =
            await api(
                "/requests",
                {
                    method:
                        "POST",

                    body:
                        JSON.stringify(
                            payload
                        )
                }
            );


        const request =
            extractData(
                result
            );


        event.target.reset();


        handleRequestTypeChange();


        if (
            request?.document
        ) {

            notify(
                `Request ${request.requestId || ""} created and preliminary document generated.`,
                "success"
            );

        } else {

            notify(
                `Request ${request?.requestId || ""} created successfully.`,
                "success"
            );
        }


        await loadRequests();

        await loadAllLands();

        await loadDashboard();


    } catch (error) {

        notify(
            error.message,
            "error"
        );
    }
}


/* =========================================================
   REQUEST LIST
   ========================================================= */

async function loadRequests() {
    if (!identity) {
        return;
    }

    try {
        /*
         * Always load the complete request list first.
         * Role-based visibility is handled below.
         */
        const result = await api("/requests");

        let requests = extractArray(result);

        /*
         * ---------------------------------------------------------
         * CITIZEN
         * ---------------------------------------------------------
         * A citizen can see requests connected to their account:
         * requester / seller / buyer.
         */
        if (identity.role === "CITIZEN") {
            requests = requests.filter(request =>
                request.requesterId === identity.userId ||
                request.sellerId === identity.userId ||
                request.buyerId === identity.userId
            );
        }

        /*
         * ---------------------------------------------------------
         * OFFICER
         * ---------------------------------------------------------
         * Officers must see requests belonging to their region.
         *
         * Do NOT depend only on request.regionId because older
         * request records/responses may not contain that field.
         *
         * We therefore verify the request against the officer's
         * regional land records as well.
         */
        else if (identity.role === "LAND_ADMIN_OFFICER") {

            let regionalLands = currentLands;

            /*
             * currentLands may not yet be populated because
             * dashboard/request loading can happen concurrently.
             */
            if (!regionalLands.length) {
                try {
                    const landResult = await api("/lands");

                    regionalLands = extractArray(landResult).filter(
                        land =>
                            land.regionId === identity.regionId
                    );
                } catch (landError) {
                    console.warn(
                        "Unable to load regional lands for request filtering:",
                        landError.message
                    );

                    regionalLands = [];
                }
            }

            const regionalLandIds = new Set(
                regionalLands.map(
                    land => land.landId
                )
            );

            requests = requests.filter(request =>
                request.regionId === identity.regionId ||
                regionalLandIds.has(request.landId)
            );
        }

        /*
         * ---------------------------------------------------------
         * SUPERVISOR
         * ---------------------------------------------------------
         * Supervisor sees the complete request lifecycle.
         */
        else if (
            identity.role === "SUPERVISORY_AUTHORITY"
        ) {
            // No filtering.
        }

        /*
         * ---------------------------------------------------------
         * STATUS FILTER
         * ---------------------------------------------------------
         * The HTML contains requestStatusFilter.
         *
         * ALL = show everything.
         * Otherwise show only the selected status.
         */
        const statusFilter =
            $("requestStatusFilter")?.value || "ALL";

        if (
            statusFilter &&
            statusFilter !== "ALL"
        ) {
            requests = requests.filter(
                request =>
                    request.status === statusFilter
            );
        }

        /*
         * Keep the filtered list available for request actions.
         */
        currentRequests = requests;

        renderRequests(requests);

    } catch (error) {
        showError(
            "requestResults",
            error.message
        );
    }
}

/* =========================================================
   REQUEST CARD
   ========================================================= */

function renderRequests(
    requests
) {

    const container =
        $("requestResults");


    if (!container) {
        return;
    }


    container.innerHTML = `

        <div
            id="requestAuditResults"
            style="display:none;"
        ></div>


        <div
            id="requestCards"
        >

            ${
                requests.length

                    ? requests
                        .map(
                            request =>
                                renderRequestCard(
                                    request
                                )
                        )
                        .join("")

                    : `

                        <div class="empty">

                            <h3>
                                No requests found
                            </h3>

                            <p>
                                There are no requests available
                                for your current role.
                            </p>

                        </div>

                    `
            }

        </div>

    `;
}

async function loadRequestLifecycleCounts() {

    try {

        const result =
            await api("/audit");


        let events =
            extractArray(
                result
            );


        /*
         * -----------------------------------------
         * SAME ROLE FILTER AS AUDIT
         * -----------------------------------------
         */

        if (
            identity.role ===
            "LAND_ADMIN_OFFICER"
        ) {

            events =
                events.filter(
                    event => {

                        if (
                            event.regionId ===
                            identity.regionId
                        ) {
                            return true;
                        }


                        if (
                            event.userId ===
                            identity.userId ||

                            event.performedBy ===
                            identity.userId
                        ) {
                            return true;
                        }


                        return false;

                    }
                );

        }


        /*
         * -----------------------------------------
         * ONLY REQUEST EVENTS
         * -----------------------------------------
         */

        events =
            events.filter(
                event => {

                    const action =
                        String(
                            event.action ||
                            event.eventType ||
                            ""
                        ).toUpperCase();


                    return (
                        action ===
                            "REQUEST_CREATED" ||

                        action ===
                            "REQUEST_REVIEWED" ||

                        action ===
                            "REQUEST_APPROVED" ||

                        action ===
                            "REQUEST_REJECTED"
                    );

                }
            );


        /*
         * -----------------------------------------
         * COUNTS
         * -----------------------------------------
         */

        const created =
            events.filter(
                event =>
                    String(
                        event.action ||
                        event.eventType ||
                        ""
                    ).toUpperCase() ===
                    "REQUEST_CREATED"
            ).length;


        const reviewed =
            events.filter(
                event =>
                    String(
                        event.action ||
                        event.eventType ||
                        ""
                    ).toUpperCase() ===
                    "REQUEST_REVIEWED"
            ).length;


        const approved =
            events.filter(
                event =>
                    String(
                        event.action ||
                        event.eventType ||
                        ""
                    ).toUpperCase() ===
                    "REQUEST_APPROVED"
            ).length;


        const rejected =
            events.filter(
                event =>
                    String(
                        event.action ||
                        event.eventType ||
                        ""
                    ).toUpperCase() ===
                    "REQUEST_REJECTED"
            ).length;


        /*
         * -----------------------------------------
         * UPDATE UI
         * ----------------------------------------- */

        const createdElement =
            $("requestCreatedCount");


        const reviewedElement =
            $("requestReviewedCount");


        const approvedElement =
            $("requestApprovedCount");


        const rejectedElement =
            $("requestRejectedCount");


        if (createdElement) {
            createdElement.textContent =
                created;
        }


        if (reviewedElement) {
            reviewedElement.textContent =
                reviewed;
        }


        if (approvedElement) {
            approvedElement.textContent =
                approved;
        }


        if (rejectedElement) {
            rejectedElement.textContent =
                rejected;
        }


    } catch (error) {

        console.warn(
            "Unable to load request lifecycle counts:",
            error.message
        );

    }

}

async function showRequestAudit(
    eventType
) {

    const auditContainer =
        $("requestAuditResults");


    if (!auditContainer) {
        return;
    }


    try {

        const result =
            await api("/audit");


        let events =
            extractArray(
                result
            );


        /*
         * -----------------------------------------
         * ROLE FILTER
         * -----------------------------------------
         */

        if (
            identity.role ===
            "LAND_ADMIN_OFFICER"
        ) {

            events =
                events.filter(
                    event => {

                        if (
                            event.regionId ===
                            identity.regionId
                        ) {
                            return true;
                        }


                        if (
                            event.userId ===
                            identity.userId ||

                            event.performedBy ===
                            identity.userId
                        ) {
                            return true;
                        }


                        return false;

                    }
                );

        }


        /*
         * -----------------------------------------
         * SELECT REQUEST EVENT TYPE
         * -----------------------------------------
         */

        events =
            events.filter(
                event =>
                    String(
                        event.action ||
                        event.eventType ||
                        ""
                    ).toUpperCase() ===
                    eventType
            );


        /*
         * -----------------------------------------
         * RENDER
         * -----------------------------------------
         */

        auditContainer.style.display =
            "block";


        auditContainer.innerHTML = `

            <div class="request-audit-header">

                <div>

                    <span class="eyebrow">
                        REQUEST AUDIT
                    </span>

                    <h3>
                        ${escapeHtml(
                            formatAuditType(
                                eventType
                            )
                        )}
                    </h3>

                </div>


                <button
                    class="btn secondary"
                    onclick="closeRequestAudit()"
                >
                    Close
                </button>

            </div>


            <div class="request-audit-list">

                ${
                    events.length

                        ? events
                            .map(
                                event =>
                                    renderAuditEvent(
                                        event
                                    )
                            )
                            .join("")

                        : `

                            <div class="empty">

                                <h3>
                                    No audit records found
                                </h3>

                                <p>
                                    No ${escapeHtml(
                                        formatAuditType(
                                            eventType
                                        )
                                    ).toLowerCase()}
                                    events are available.
                                </p>

                            </div>

                        `
                }

            </div>

        `;


        auditContainer.scrollIntoView({
            behavior: "smooth",
            block: "start"
        });


    } catch (error) {

        console.error(
            "Request audit error:",
            error
        );


        notify(
            "Unable to load request audit.",
            "error"
        );

    }

}

function closeRequestAudit() {

    const container =
        $("requestAuditResults");


    if (!container) {
        return;
    }


    container.style.display =
        "none";


    container.innerHTML =
        "";

}

function formatAuditType(
    eventType
) {

    const labels = {

        REQUEST_CREATED:
            "Request Created",

        REQUEST_REVIEWED:
            "Request Reviewed",

        REQUEST_APPROVED:
            "Request Approved",

        REQUEST_REJECTED:
            "Request Rejected"

    };


    return (
        labels[eventType] ||
        eventType
            .replaceAll(
                "_",
                " "
            )
            .replace(
                /\b\w/g,
                character =>
                    character.toUpperCase()
            )
    );

}

/* =========================================================
   REQUEST CARD RENDERING
   ========================================================= */

function renderRequestCard(
    request
) {

    const isCitizen =
        identity?.role ===
        "CITIZEN";


    const isOfficer =
        identity?.role ===
        "LAND_ADMIN_OFFICER";


    const isSupervisor =
        identity?.role ===
        "SUPERVISORY_AUTHORITY";


    const status =
        request.status ||
        "UNKNOWN";


    const statusClass =
        statusClassName(
            status
        );


    const validationText =
        request.validationMessage ||
        request.reviewNotes ||
        "";


    let validationHtml =
        "";


    /*
     * Validation / rejection messages
     * are displayed according to the actual
     * request status.
     */

    if (
        validationText
    ) {

        const messageClass =
            status === "REJECTED"
                ? "callout error"
                : status === "APPROVED" ||
                  status === "COMPLETED"
                    ? "callout success"
                    : "callout";


        validationHtml = `

            <div class="${messageClass}">

                ${escapeHtml(
                    validationText
                )}

            </div>

        `;
    }


    let actions = "";


    /*
     * -----------------------------------------
     * BUYER ACCEPTANCE
     * -----------------------------------------
     */

    if (

        isCitizen &&

        request.requestType ===
            "OWNERSHIP_TRANSFER" &&

        request.status ===
            "PENDING_BUYER_ACCEPTANCE" &&

        request.buyerId ===
            identity.userId

    ) {

        actions += `

            <button
                class="btn primary"
                onclick="acceptRequest('${escapeHtml(
                    request.requestId
                )}')"
            >
                Accept Transfer
            </button>

        `;
    }


    /*
 * -----------------------------------------
 * OFFICER REVIEW
 * -----------------------------------------
 */

if (

    isOfficer &&

    request.status ===
        "PENDING_AUTHORITY_REVIEW"

) {

    const isValidated =
        request.validationResult ===
        "VALIDATED";


    actions += `

        <button
            class="btn secondary"
            onclick="reviewRequest('${escapeHtml(
                request.requestId
            )}')"
            ${isValidated ? "disabled" : ""}
        >
            ${
                isValidated
                    ? "Validated"
                    : "Validate"
            }
        </button>


        <button
            class="btn primary"
            onclick="approveRequest('${escapeHtml(
                request.requestId
            )}')"
            ${!isValidated ? "disabled" : ""}
            title="${
                !isValidated
                    ? "Validation is required before approval."
                    : "Approve validated request."
            }"
        >
            Approve
        </button>


                <button
            class="btn danger"
            onclick="rejectRequest('${escapeHtml(
                request.requestId
            )}')"
            title="Reject this request and release the land for a new request."
        >
            Reject
        </button>
    `;
}

    /*
     * -----------------------------------------
     * SUPERVISORY VIEW
     * -----------------------------------------
     */

    if (
    isSupervisor
) {

    actions += `

        <button
            class="btn secondary"
            onclick="viewRequestDetails('${escapeHtml(
                request.requestId
            )}')"
        >
            View Request
        </button>

    `;
}


    /*
 * -----------------------------------------
 * COMPLETED DOCUMENT
 * -----------------------------------------
 */

if (request.status === "COMPLETED") {

    actions += `
        <button
            class="btn secondary"
            onclick="loadDocumentsForRequest('${escapeHtml(
                request.requestId
            )}')"
        >
            View Documents
        </button>
    `;

    if (isOfficer) {
        actions += `
            <button
                class="btn primary"
                onclick="recoverFinalDocument('${escapeHtml(
                    request.requestId
                )}')"
            >
                Recover Final Document
            </button>
        `;
    }
}

    return `

        <article class="record request-card">

            <div class="record-head">

                <div>

                    <span class="eyebrow">

                        ${escapeHtml(
                            request.requestId
                        )}

                    </span>


                    <h3>

                        ${escapeHtml(
                            formatRequestType(
                                request.requestType
                            )
                        )}

                    </h3>


                    <p class="record-sub">

                        Land:
                        ${escapeHtml(
                            request.landId
                        )}

                    </p>

                </div>


                <span class="chip ${statusClass}">

                    ${escapeHtml(
                        formatRequestStatus(
                            status
                        )
                    )}

                </span>

            </div>


            <div class="grid">

                ${gridValue(
                    "Requester",
                    request.requesterId
                )}


                ${
                    request.sellerId
                        ? gridValue(
                            "Seller",
                            request.sellerId
                        )
                        : ""
                }


                ${
                    request.buyerId
                        ? gridValue(
                            "Buyer",
                            request.buyerId
                        )
                        : ""
                }


                ${
                    request.regionId
                        ? gridValue(
                            "Region",
                            regionLabel(
                                request.regionId
                            )
                        )
                        : ""
                }


                ${
                    request.requestedArea !==
                    null &&
                    request.requestedArea !==
                    undefined
                        ? gridValue(
                            "Requested Area",
                            `${request.requestedArea} ${
                                request.areaUnit || ""
                            }`
                        )
                        : ""
                }


                ${
                    request.requestedLandUse
                        ? gridValue(
                            "Requested Land Use",
                            request.requestedLandUse
                        )
                        : ""
                }


                ${
                    request.requestedLandType
                        ? gridValue(
                            "Requested Land Type",
                            request.requestedLandType
                        )
                        : ""
                }


                ${gridValue(
                    "Created",
                    formatDate(
                        request.createdAt
                    )
                )}

            </div>


            ${
                request.details ||
                request.reason

                    ? `

                        <div class="request-details">

                            <strong>
                                Request Details
                            </strong>

                            <p>
                                ${escapeHtml(
                                    request.details ||
                                    request.reason
                                )}
                            </p>

                        </div>

                    `

                    : ""
            }


            ${validationHtml}


            ${
                actions
                    ? `

                        <div class="actions">

                            ${actions}

                        </div>

                    `
                    : ""
            }

        </article>

    `;
}


/* =========================================================
   REQUEST TYPE LABEL
   ========================================================= */

function formatRequestType(
    type
) {

    const labels = {

        OWNERSHIP_TRANSFER:
            "Ownership Transfer",

        AREA_MODIFICATION:
            "Land Area Modification",

        LAND_USE_MODIFICATION:
            "Land Use Modification",

        LAND_TYPE_MODIFICATION:
            "Land Type Modification",

        OTHER_MODIFICATION:
            "Other Land Modification"
    };


    return (
        labels[type] ||
        type ||
        "-"
    );
}


/* =========================================================
   REQUEST STATUS LABEL
   ========================================================= */

function formatRequestStatus(
    status
) {

    const labels = {

        DRAFT:
            "Draft",

        PENDING_BUYER_ACCEPTANCE:
            "Pending Buyer Acceptance",

        PENDING_AUTHORITY_REVIEW:
            "Pending Authority Review",

        APPROVED:
            "Approved",

        REJECTED:
            "Rejected",

        COMPLETED:
            "Completed"
    };


    return labels[status] ||
        String(status || "Unknown")
            .replaceAll("_", " ");
}


/* =========================================================
   REQUEST STATUS CLASS
   ========================================================= */

function statusClassName(
    status
) {

    switch (status) {

        case "COMPLETED":
        case "APPROVED":
        case "VALIDATED":    

            return "success";


        case "REJECTED":

            return "danger";


        case "PENDING_BUYER_ACCEPTANCE":
        case "PENDING_AUTHORITY_REVIEW":

            return "warning";


        default:

            return "";
    }
}


/* =========================================================
   BUYER ACCEPTANCE
   ========================================================= */

async function acceptRequest(
    requestId
) {

    if (
        identity?.role !==
        "CITIZEN"
    ) {

        notify(
            "Only the designated buyer can accept a transfer.",
            "error"
        );

        return;
    }


    const confirmed =
        window.confirm(
            "Accept this ownership transfer?"
        );


    if (!confirmed) {
        return;
    }


    try {

        await api(
            "/requests/accept",
            {
                method:
                    "POST",

                body:
                    JSON.stringify({

                        requestId,
                        buyerId:
                            identity.userId
                    })
            }
        );


        notify(
            "Transfer accepted. It is now waiting for authority review.",
            "success"
        );


        await loadRequests();

        await loadDashboard();

        await loadAllLands();


    } catch (error) {

        notify(
            error.message,
            "error"
        );
    }
}


/* =========================================================
   OFFICER REVIEW / VALIDATION
   ========================================================= */

async function reviewRequest(
    requestId
) {

    if (
        identity?.role !==
        "LAND_ADMIN_OFFICER"
    ) {

        notify(
            "Officer access required.",
            "error"
        );

        return;
    }


    /*
     * Validation is automatic.
     *
     * No notes are requested from the officer.
     */

    try {

        await api(
            "/requests/review",
            {
                method:
                    "POST",

                body:
                    JSON.stringify({

                        requestId,

                        officerId:
                            identity.userId,

                        reviewNotes:
                            "Database and blockchain state verified."
                    })
            }
        );


        notify(
            "Database and blockchain state verified.",
            "success"
        );


        await loadRequests();

        await loadDashboard();

    } catch (error) {

        notify(
            error.message,
            "error"
        );
    }
}

/* =========================================================
   APPROVE REQUEST
   ========================================================= */

async function approveRequest(
    requestId
) {

    if (
        identity?.role !==
        "LAND_ADMIN_OFFICER"
    ) {

        notify(
            "Officer access required.",
            "error"
        );

        return;
    }


    const confirmed =
        window.confirm(
            "Approve this request and register the resulting land change?"
        );


    if (!confirmed) {
        return;
    }


    try {

        const result =
            await api(
                "/requests/approve",
                {
                    method:
                        "POST",

                    body:
                        JSON.stringify({
                            requestId,

                            officerId:
                                identity.userId
                        })
                }
            );


        const data =
            extractData(
                result
            );


                if (
            data?.document
        ) {
            notify(
                "Request approved and final registered document generated.",
                "success"
            );

        } else if (
            data?.documentStatus === "FAILED"
        ) {
            notify(
                "Land request was completed, but final document generation failed. Use Recover Final Document on the completed request.",
                "warning"
            );

        } else {
            notify(
                "Request approved successfully.",
                "success"
            );
        }


        await loadRequests();

        await loadAllLands();

        await loadDashboard();

        await loadDocuments();


    } catch (error) {

        notify(
            error.message,
            "error"
        );
    }
}

/* =========================================================
   RECOVER FINAL DOCUMENT
   ========================================================= */

async function recoverFinalDocument(
    requestId
) {
    if (
        identity?.role !==
        "LAND_ADMIN_OFFICER"
    ) {
        notify(
            "Officer access required.",
            "error"
        );

        return;
    }

    const confirmed =
        window.confirm(
            "Check this completed request and generate its final document if it is missing? The land approval will not be repeated."
        );

    if (!confirmed) {
        return;
    }

    try {
        const result =
            await api(
                "/requests/recover-final-document",
                {
                    method: "POST",
                    body: JSON.stringify({
                        requestId,
                        officerId: identity.userId
                    })
                }
            );

        const data =
            extractData(result);

        if (
            data?.documentStatus ===
            "ALREADY_EXISTS"
        ) {
            notify(
                "A final document already exists. No duplicate was created.",
                "success"
            );
        } else {
            notify(
                "Final document generated, stored and anchored successfully.",
                "success"
            );
        }

        await loadRequests();
        await loadDocuments();

    } catch (error) {
        console.error(
            "Final document recovery failed:",
            error
        );

        notify(
            error.message,
            "error"
        );
    }
}
/* =========================================================
   REJECT REQUEST
   ========================================================= */

async function rejectRequest(
    requestId
) {

    if (
        identity?.role !==
        "LAND_ADMIN_OFFICER"
    ) {

        notify(
            "Officer access required.",
            "error"
        );

        return;
    }


    const reason =
        window.prompt(
            "Enter rejection reason:"
        );


    if (
        reason === null ||
        !reason.trim()
    ) {

        notify(
            "A rejection reason is required.",
            "error"
        );

        return;
    }


    try {

        await api(
            "/requests/reject",
            {
                method:
                    "POST",

                body:
                    JSON.stringify({
                        requestId,

                        officerId:
                            identity.userId,

                        reason:
                            reason.trim()
                    })
            }
        );


        notify(
            "Request rejected and recorded.",
            "success"
        );


        await loadRequests();

        await loadAllLands();

        await loadDashboard();


    } catch (error) {

        notify(
            error.message,
            "error"
        );
    }
}


/* =========================================================
   REQUEST DETAILS
   ========================================================= */

async function viewRequestDetails(
    requestId
) {

    const request =
        currentRequests.find(
            item =>
                item.requestId ===
                requestId
        );


    if (!request) {

        notify(
            "Request not found.",
            "error"
        );

        return;
    }


    const message = [

        `Request: ${request.requestId}`,

        `Land: ${request.landId}`,

        `Type: ${formatRequestType(
            request.requestType
        )}`,

        `Status: ${formatRequestStatus(
            request.status
        )}`,

        `Requester: ${request.requesterId}`,

        request.sellerId
            ? `Seller: ${request.sellerId}`
            : null,

        request.buyerId
            ? `Buyer: ${request.buyerId}`
            : null,

        request.regionId
            ? `Region: ${regionLabel(
                request.regionId
            )}`
            : null,

        request.details
            ? `Details: ${request.details}`
            : null,

        request.reviewNotes
            ? `Review: ${request.reviewNotes}`
            : null,

        request.validationMessage
            ? `Validation: ${request.validationMessage}`
            : null

    ]
        .filter(Boolean)
        .join("\n");


    window.alert(
        message
    );
}
/* =========================================================
   DOCUMENTS
   ========================================================= */

async function loadDocuments() {

    const container =
        $("documentResults");


    if (!identity) {
      if (container) {
          container.innerHTML = `
              <div class="empty">
                  <h3>Connect MetaMask</h3>
                  <p>
                    Registered documents require
                    authenticated access.
                  </p>
              </div>
          `;
       }
       return;
    }


    try {

        /* -----------------------------------------
           LOAD LAND RECORDS
           ----------------------------------------- */

        const landResult =
            await api("/lands");

        let lands =
            extractArray(
                landResult
            );


        /* -----------------------------------------
           ROLE-BASED LAND VISIBILITY
           ----------------------------------------- */

        if (
            identity.role ===
            "CITIZEN"
        ) {

            lands =
                lands.filter(
                    land =>
                        land.currentOwnerId ===
                        identity.userId
                );

        }


        else if (
            identity.role ===
            "LAND_ADMIN_OFFICER"
        ) {

            lands =
                lands.filter(
                    land =>
                        land.regionId ===
                        identity.regionId
                );

        }


        /*
         * SUPERVISOR:
         * No filtering.
         * Supervisor can see documents
         * from all land records.
         */


        /* -----------------------------------------
           LOAD REQUESTS
           ----------------------------------------- */

        const requestResult =
            await api("/requests");

        let requests =
            extractArray(
                requestResult
            );


        /* -----------------------------------------
           ROLE-BASED REQUEST VISIBILITY
           ----------------------------------------- */

        if (
            identity.role ===
            "CITIZEN"
        ) {

            requests =
                requests.filter(
                    request =>

                        request.requesterId ===
                            identity.userId ||

                        request.sellerId ===
                            identity.userId ||

                        request.buyerId ===
                            identity.userId
                );

        }


        else if (
            identity.role ===
            "LAND_ADMIN_OFFICER"
        ) {

            requests =
                requests.filter(
                    request => {

                        if (
                            request.regionId ===
                            identity.regionId
                        ) {
                            return true;
                        }


                        const relatedLand =
                            lands.find(
                                land =>
                                    land.landId ===
                                    request.landId
                            );


                        return (
                            relatedLand &&
                            relatedLand.regionId ===
                            identity.regionId
                        );

                    }
                );

        }


        /*
         * SUPERVISOR:
         * Can see all requests.
         */


        /* -----------------------------------------
           REQUEST STATUS MAP
           ----------------------------------------- */

        const requestStatusMap =
            new Map(
                requests.map(
                    request => [
                        request.requestId,
                        request.status
                    ]
                )
            );


        /* -----------------------------------------
           DOCUMENT MAP
           -----------------------------------------

           Map prevents duplicate documents when
           the same document is returned through
           both land and request endpoints.
        */

        const documentMap =
            new Map();


        /* -----------------------------------------
           LOAD DOCUMENTS BY LAND
           ----------------------------------------- */

        for (
            const land of lands
        ) {

            try {

                const result =
                    await api(
                        `/documents/land/${encodeURIComponent(
                            land.landId
                        )}`
                    );


                const documents =
                    extractArray(
                        result
                    );


                documents.forEach(
                    document => {

                        if (
                            document &&
                            document.documentId
                        ) {

                            documentMap.set(
                                document.documentId,
                                {
                                    ...document,

                                    landId:
                                        document.landId ||
                                        land.landId,

                                    requestStatus:
                                        requestStatusMap.get(
                                            document.requestId
                                        ) || ""
                                }
                            );

                        }

                    }
                );


            } catch (error) {

                /*
                 * A land record may have
                 * no documents.
                 */

                console.warn(
                    `Could not load documents for ${land.landId}:`,
                    error.message
                );

            }

        }


        /* -----------------------------------------
           LOAD DOCUMENTS BY REQUEST
           -----------------------------------------

           IMPORTANT FIX:
           Some documents are associated with
           a request and may not be discovered
           correctly through the land endpoint.

           Therefore also load:
           /documents/request/:requestId
        */

        for (
            const request of requests
        ) {

            if (
                !request.requestId
            ) {
                continue;
            }


            try {

                const result =
                    await api(
                        `/documents/request/${encodeURIComponent(
                            request.requestId
                        )}`
                    );


                const documents =
                    extractArray(
                        result
                    );


                documents.forEach(
                    document => {

                        if (
                            document &&
                            document.documentId
                        ) {

                            documentMap.set(
                                document.documentId,
                                {
                                    ...document,

                                    landId:
                                        document.landId ||
                                        request.landId ||
                                        "",

                                    requestStatus:
                                        request.status ||
                                        ""
                                }
                            );

                        }

                    }
                );


            } catch (error) {

                /*
                 * A request may legitimately
                 * have no documents.
                 */

                console.warn(
                    `Could not load documents for request ${request.requestId}:`,
                    error.message
                );

            }

        }


        /* -----------------------------------------
           SORT NEWEST FIRST
           ----------------------------------------- */

        const documents =
            Array.from(
                documentMap.values()
            ).sort(
                (a, b) => {

                    const dateA =
                        new Date(
                            a.createdAt || 0
                        ).getTime();

                    const dateB =
                        new Date(
                            b.createdAt || 0
                        ).getTime();

                    return dateB - dateA;

                }
            );


        /* -----------------------------------------
           RENDER DOCUMENTS
           ----------------------------------------- */

        renderDocuments(
            documents
        );


    } catch (error) {

        console.error(
            "Document loading error:",
            error
        );


        if (container) {
           showError(
              "documentResults",
              error.message
            );
        }

    }

}

/* =========================================================
   DOCUMENTS FOR REQUEST
   ========================================================= */

async function loadDocumentsForRequest(requestId) {
    if (!identity) return;

    try {
        const [documentResult, requestResult] = await Promise.all([
            api(`/documents/request/${encodeURIComponent(requestId)}`),
            api(`/requests/${encodeURIComponent(requestId)}`)
        ]);

        const documents = extractArray(documentResult);
        const request = extractData(requestResult);

        const documentsWithStatus = documents.map(document => ({
            ...document,
            requestStatus: request?.status || ""
        }));

        renderDocuments(documentsWithStatus);
        showPage("documents");

    } catch (error) {
        console.error("Request document loading error:", error);

        notify(error.message, "error");
    }
}
/* =========================================================
   DOCUMENTS FOR LAND
   ========================================================= */

async function loadDocumentsForLand(
    landId
) {

    if (!identity) {
        return;
    }


    try {

        const result =
            await api(
                `/documents/land/${encodeURIComponent(
                    landId
                )}`
            );


        const documents =
            extractArray(result);


        renderDocuments(
            documents
        );


        showPage(
            "documents"
        );


    } catch (error) {

        notify(
            error.message,
            "error"
        );
    }
}


/* =========================================================
   DOCUMENT TYPE LABEL
   ========================================================= */

function documentTypeLabel(
    type
) {

    const labels = {

        PRELIMINARY_TRANSACTION_RECORD:
            "Preliminary Transaction Record",

        LAND_ALLOCATION_RECORD:
            "Final Land Allocation Record",

        LAND_TRANSFER_RECORD:
            "Final Land Transfer Record",

        LAND_AREA_MODIFICATION_RECORD:
            "Final Land Area Modification Record",

        LAND_USE_MODIFICATION_RECORD:
            "Final Land Use Modification Record",

        LAND_TYPE_MODIFICATION_RECORD:
            "Final Land Type Modification Record",

        LAND_MODIFICATION_RECORD:
            "Final Land Modification Record"
    };


    return (
        labels[type] ||
        type ||
        "System Record"
    );
}


/* =========================================================
   PRELIMINARY DOCUMENT CHECK
   ========================================================= */

function isPreliminaryDocument(
    document
) {

    return (

        document.documentType ===
            "PRELIMINARY_TRANSACTION_RECORD" ||

        document.documentType ===
            "PRELIMINARY_TRANSFER_RECORD" ||

        document.documentType ===
            "PRELIMINARY_MODIFICATION_RECORD" ||

        String(
            document.documentType || ""
        )
            .toUpperCase()
            .includes("PRELIMINARY")

    );
}
/* =========================================================
   PRELIMINARY DOCUMENT WORKFLOW STATUS
   ========================================================= */

function preliminaryDocumentStatus(
    document
) {

    const requestStatus =
        String(
            document.requestStatus ||
            ""
        ).toUpperCase();


    switch (
        requestStatus
    ) {

        case "PENDING_BUYER_ACCEPTANCE":

            return {
                label:
                    "PENDING BUYER ACCEPTANCE",

                className:
                    "warning"
            };


        case "PENDING_AUTHORITY_REVIEW":

            return {
                label:
                    "PENDING AUTHORITY REVIEW",

                className:
                    "warning"
            };


        case "REJECTED":

            return {
                label:
                    "REJECTED",

                className:
                    "danger"
            };


        case "COMPLETED":
        case "APPROVED":

            return {
                label:
                    "APPROVED",

                className:
                    "success"
            };


        default:

            return {
                label:
                    "PRELIMINARY",

                className:
                    "warning"
            };
    }
}

/* =========================================================
   DOCUMENT STATUS
   ========================================================= */

function documentStatus(
    document
) {

    /*
     * Preliminary documents are intentionally
     * NOT presented as blockchain-anchored
     * final records.
     */

    if (
    isPreliminaryDocument(
        document
    )
) {

    return preliminaryDocumentStatus(
        document
    );
}


    /*
     * Final document with both IPFS and
     * blockchain anchor.
     */

    if (
        document.ipfsCid &&
        document.blockchainReference
    ) {

        return {

            label:
                "BLOCKCHAIN ANCHORED",

            className:
                "success"
        };
    }


    /*
     * Document uploaded to IPFS but not
     * yet anchored.
     */

    if (
        document.ipfsCid
    ) {

        return {

            label:
                "IPFS STORED",

            className:
                "success"
        };
    }


    return {

        label:
            "SYSTEM RECORD",

        className:
            ""
    };
}


/* =========================================================
   DOCUMENT RENDERING
   ========================================================= */

function renderDocuments(
    documents
) {
    const container = $("documentResults");

    if (!container) {
        console.warn(
            "Document results container was not found."
        );

        return;
    }

    if (!Array.isArray(documents) || !documents.length) {

        container.innerHTML = `

            <div class="empty">

                <h3>
                    No documents found
                </h3>

                <p>
                    No documents are available
                    for your current access level.
                </p>

            </div>

        `;

        return;
    }


    container.innerHTML =

        documents
            .map(
                document =>
                    renderDocumentCard(
                        document
                    )
            )
            .join("");
}


/* =========================================================
   DOCUMENT CARD
   ========================================================= */

function renderDocumentCard(
    document
) {

    const status =
        documentStatus(
            document
        );


    const preliminary =
        isPreliminaryDocument(
            document
        );


    return `

        <article class="record document-card">

            <div class="record-head">

                <div>

                    <span class="eyebrow">

                        ${escapeHtml(
                            document.documentId
                        )}

                    </span>


                    <h3>

                        ${escapeHtml(
                            documentTypeLabel(
                                document.documentType
                            )
                        )}

                    </h3>


                    <p class="record-sub">

                        ${
                            document.landId
                                ? `Land: ${escapeHtml(
                                    document.landId
                                )}`
                                : "System document"
                        }

                    </p>

                </div>


                <span class="chip ${status.className}">

                    ${status.label}

                </span>

            </div>


            <div class="grid">

                ${
                    document.requestId
                        ? gridValue(
                            "Request",
                            document.requestId
                        )
                        : ""
                }


                ${
                    document.transactionId
                        ? gridValue(
                            "Transaction",
                            document.transactionId
                        )
                        : ""
                }


                ${gridValue(
                    "Created",
                    formatDate(
                        document.createdAt
                    )
                )}


                ${
                    document.sha256Hash
                        ? gridValue(
                            "SHA-256",
                            document.sha256Hash
                        )
                        : ""
                }


                ${
                    document.ipfsCid
                        ? gridValue(
                            "IPFS CID",
                            document.ipfsCid
                        )
                        : ""
                }


                ${
                    document.blockchainReference
                        ? gridValue(
                            "Blockchain Reference",
                            document.blockchainReference
                        )
                        : ""
                }

            </div>


            ${
                !preliminary && document.ipfsCid
                    ? `
                        <button
                           class="btn secondary"
                           onclick="verifyDocumentIntegrity('${escapeHtml(
                              document.documentId
                           )}', this)"
                        >
                           Verify Integrity
                        </button>

                        <span
                            class="integrity-result"
                            aria-live="polite"
                        ></span>
                      `
                    : ""
            }


            <div class="actions">

                ${
                    document.documentId

                        ? `

                            <button
                                class="btn secondary"
                                onclick="openDocument('${escapeHtml(
                                    document.documentId
                                )}')"
                            >
                                Open Document
                            </button>

                          `

                        : ""
                }


                ${
                    document.ipfsCid

                        ? `

                            <button
                                class="btn secondary"
                                onclick="openIpfsDocument('${escapeHtml(
                                    document.ipfsCid
                                )}')"
                            >
                                Open IPFS
                            </button>

                          `

                        : ""
                }

            </div>

        </article>

    `;
}

// =========================================================
// DOCUMENT INTEGRITY VERIFICATION
// =========================================================

async function verifyDocumentIntegrity(
    documentId,
    button
) {
    if (!documentId || !button) {
        return;
    }

    const card =
        button.closest(".document-card");

    const resultElement =
        card?.querySelector(".integrity-result");

    if (!resultElement) {
        return;
    }

    const originalText =
        button.textContent;

    button.disabled = true;
    button.textContent = "Verifying...";

    resultElement.textContent = "";
    resultElement.className = "integrity-result";

    try {
        const result =
            await api(
                `/documents/${encodeURIComponent(documentId)}/verify`
            );

        if (result.verified === true) {
            resultElement.textContent =
                "âœ“ Verified â€” IPFS and blockchain records match.";

            resultElement.classList.add("success");

        } else {
            resultElement.textContent =
                `âœ— Failed â€” ${result.message || "Integrity verification failed."}`;

            resultElement.classList.add("error");
        }

    } catch (error) {
        console.error(
            "Document verification request failed:",
            error
        );

        resultElement.textContent =
            `âœ— Failed â€” ${error.message || "Unable to verify document."}`;

        resultElement.classList.add("error");

    } finally {
        button.disabled = false;
        button.textContent = originalText;
    }
}
/* =========================================================
   OPEN GENERATED PDF
   ========================================================= */

function openDocument(
    documentId
) {

    if (!documentId) {

        notify(
            "Document ID is unavailable.",
            "error"
        );

        return;
    }


    const url =
        `${API_BASE}/documents/${encodeURIComponent(
            documentId
        )}/download`;


    window.open(
        url,
        "_blank",
        "noopener,noreferrer"
    );
}


/* =========================================================
   IPFS DOCUMENT
   ========================================================= */


function openIpfsDocument(cid) {
    if (!cid) {
        notify(
            "IPFS CID is unavailable.",
            "error"
        );
        return;
    }

    const host =
        window.location.hostname || "localhost";

    const gateway =
        `http://${host}:8080/ipfs/${encodeURIComponent(cid)}`;

    window.open(
        gateway,
        "_blank",
        "noopener,noreferrer"
    );
}


/* =========================================================
   HISTORY
   ========================================================= */
function loadHistoryFromInput() {

    const input =
        $("historyLandId");

    const landId =
        input?.value.trim();

    if (!landId) {
        notify(
            "Enter a Land ID.",
            "error"
        );

        return;
    }

    loadHistoryFor(
        landId
    );
}
async function loadHistoryFor(
    landId
) {

    if (!identity) {

        notify(
            "Land history is available only to authenticated users.",
            "error"
        );

        return;
    }


    try {

        const result =
            await api(
                `/lands/${encodeURIComponent(
                    landId
                )}/history`
            );


        const history =
            extractArray(result);


        renderHistory(
            history,
            landId
        );


        showPage(
            "history"
        );


    } catch (error) {

        notify(
            error.message,
            "error"
        );
    }
}


/* =========================================================
   HISTORY RENDERING
   ========================================================= */

function renderHistory(
    events,
    landId
) {

    const container =
        $("historyResults");


    if (!container) {
        return;
    }


    if (!events.length) {

        container.innerHTML = `

            <div class="empty">

                <h3>
                    No history found
                </h3>

                <p>
                    No recorded land events are available
                    for ${escapeHtml(landId)}.
                </p>

            </div>

        `;

        return;
    }


    container.innerHTML = `

        <div class="section-heading">

            <div>

                <span class="eyebrow">
                    LAND HISTORY
                </span>

                <h3>
                    ${escapeHtml(landId)}
                </h3>

            </div>

        </div>


        <div class="timeline">

            ${
                events
                    .map(
                        event =>
                            renderHistoryEvent(
                                event
                            )
                    )
                    .join("")
            }

        </div>

    `;
}


/* =========================================================
   HISTORY EVENT
   ========================================================= */

function renderHistoryEvent(
    event
) {

    const eventType =
        event.eventType ||
        "LAND_EVENT";


    return `

        <article class="timeline-item">

            <div class="timeline-dot"></div>


            <div class="timeline-content">

                <div class="record-head">

                    <div>

                        <span class="eyebrow">

                            ${escapeHtml(
                                event.eventId ||
                                eventType
                            )}

                        </span>


                        <h3>

                            ${escapeHtml(
                                formatEventType(
                                    eventType
                                )
                            )}

                        </h3>

                    </div>


                    <span class="chip">

                        ${escapeHtml(
                            formatDate(
                                event.createdAt
                            )
                        )}

                    </span>

                </div>


                <div class="grid">

                    ${
                        event.previousOwnerId ||
                        event.newOwnerId

                            ? gridValue(
                                "Ownership",
                                `${
                                    event.previousOwnerId ||
                                    "GOVERNMENT"
                                } â†’ ${
                                    event.newOwnerId ||
                                    "GOVERNMENT"
                                }`
                            )

                            : ""
                    }


                    ${
                        event.previousArea !==
                            null &&
                        event.previousArea !==
                            undefined

                            ? gridValue(
                                "Area",
                                `${
                                    event.previousArea
                                } â†’ ${
                                    event.newArea
                                }`
                            )

                            : ""
                    }


                    ${
                        event.previousLandUse ||
                        event.newLandUse

                            ? gridValue(
                                "Land Use",
                                `${
                                    event.previousLandUse ||
                                    "-"
                                } â†’ ${
                                    event.newLandUse ||
                                    "-"
                                }`
                            )

                            : ""
                    }


                    ${
                        event.previousLandType ||
                        event.newLandType

                            ? gridValue(
                                "Land Type",
                                `${
                                    event.previousLandType ||
                                    "-"
                                } â†’ ${
                                    event.newLandType ||
                                    "-"
                                }`
                            )

                            : ""
                    }


                    ${
                        event.performedBy
                            ? gridValue(
                                "Performed By",
                                event.performedBy
                            )
                            : ""
                    }


                    ${
                        event.documentId
                            ? gridValue(
                                "Document",
                                event.documentId
                            )
                            : ""
                    }

                </div>


                ${
                    event.reason ||
                    event.description

                        ? `

                            <p class="record-description">

                                ${escapeHtml(
                                    event.description ||
                                    event.reason
                                )}

                            </p>

                          `

                        : ""
                }


                ${
                    event.blockchainReference

                        ? `

                            <div class="callout success">

                                Blockchain transaction:

                                <br>

                                <code>
                                    ${escapeHtml(
                                        event.blockchainReference
                                    )}
                                </code>

                            </div>

                          `

                        : ""
                }

            </div>

        </article>

    `;
}


/* =========================================================
   EVENT TYPE LABEL
   ========================================================= */

function formatEventType(
    type
) {

    const labels = {

        LAND_REGISTRATION:
            "Land Registration",

        LAND_ALLOCATION:
            "Government Land Allocation",

        LAND_ALLOCATION_RECONCILIATION:
            "Allocation Reconciliation",

        TRANSFER_PROPOSED:
            "Ownership Transfer Proposed",

        TRANSFER_ACCEPTED:
            "Ownership Transfer Accepted",

        TRANSFER_APPROVED:
            "Ownership Transfer Approved",

        TRANSFER_REJECTED:
            "Ownership Transfer Rejected",

        LAND_UPDATE_PROPOSED:
            "Land Update Proposed",

        LAND_UPDATE_APPROVED:
            "Land Update Approved",

        LAND_UPDATE_REJECTED:
            "Land Update Rejected",

        REQUEST_CREATED:
            "Request Created",

        REQUEST_REVIEWED:
            "Request Reviewed",

        REQUEST_APPROVED:
            "Request Approved",

        REQUEST_REJECTED:
            "Request Rejected"
    };


    return (
        labels[type] ||
        type
            .replaceAll("_", " ")
            .replace(
                /\b\w/g,
                character =>
                    character.toUpperCase()
            )
    );
}
/* =========================================================
   AUDIT
   ========================================================= */

async function loadAudit() {

    if (!identity) {
        return;
    }


    /*
     * Only officers and supervisors can access
     * the administrative audit trail.
     */

    if (
        identity.role !==
            "LAND_ADMIN_OFFICER" &&

        identity.role !==
            "SUPERVISORY_AUTHORITY"
    ) {

        const container =
            $("auditResults");

        if (container) {

            container.innerHTML = `

                <div class="empty">

                    <h3>
                        Audit access restricted
                    </h3>

                    <p>
                        Your role does not have access
                        to the administrative audit trail.
                    </p>

                </div>

            `;
        }

        return;
    }


    try {

        /*
         * ---------------------------------------------------------
         * ALWAYS FETCH FRESH DATA
         * ---------------------------------------------------------
         *
         * Audit events  -> detailed audit trail
         * Lands         -> registered land count
         * Requests      -> real request / transfer count
         */

        const [
            auditResult,
            landResult,
            requestResult
        ] = await Promise.all([

            api("/audit"),

            api("/lands"),

            api("/requests")

        ]);


        let events =
            extractArray(
                auditResult
            );


        let lands =
            extractArray(
                landResult
            );


        let requests =
            extractArray(
                requestResult
            );


        /*
         * ---------------------------------------------------------
         * ROLE-BASED VISIBILITY
         * ---------------------------------------------------------
         */

        if (
            identity.role ===
            "LAND_ADMIN_OFFICER"
        ) {

            
            // Identify all lands belonging to this officer's region.
            const officerRegionId =
                String(identity.regionId || "");

            const officerRegionLandIds =
                new Set(
                    lands
                        .filter(land =>
                            String(land.regionId || "") ===
                            officerRegionId
                        )
                        .map(land => String(land.landId))
                );

            // Identify requests associated with those regional lands.
            const officerRegionRequestIds =
                new Set(
                    requests
                        .filter(request => {
                            if (
                                String(request.regionId || "") ===
                                officerRegionId
                            ) {
                                return true;
                            }

                            return officerRegionLandIds.has(
                                String(request.landId || "")
                            );
                        })
                        .map(request => String(request.requestId))
                );

            events = events.filter(event => {
                let details = event?.details || {};

                // Parse JSON-string details safely.
                if (typeof details === "string") {
                    try {
                        details = JSON.parse(details);
                    } catch {
                        details = {};
                    }
                }

                if (
                    !details ||
                    typeof details !== "object" ||
                    Array.isArray(details)
                ) {
                    details = {};
                }

                // Check direct region references.
                const eventRegionId =
                    event.regionId ||
                    details.regionId ||
                    details.region_id ||
                    null;

                if (
                    eventRegionId &&
                    String(eventRegionId) === officerRegionId
                ) {
                    return true;
                }

                // Check direct and nested land references.
                const eventLandId =
                    details.landId ||
                    details.land_id ||
                    event.landId ||
                    (
                        String(event.entityType || "").toUpperCase() === "LAND"
                            ? event.entityId
                            : null
                    );

                if (
                    eventLandId &&
                    officerRegionLandIds.has(String(eventLandId))
                ) {
                    return true;
                }

                // Check request references against regional requests.
                const eventRequestId =
                    details.requestId ||
                    details.request_id ||
                    event.requestId ||
                    (
                        String(event.entityType || "").toUpperCase() === "LAND_REQUEST"
                            ? event.entityId
                            : null
                    );

                if (
                    eventRequestId &&
                    officerRegionRequestIds.has(String(eventRequestId))
                ) {
                    return true;
                }

                // Do not expose an out-of-region event just because
                // this officer happened to perform the action.
                return false;
            });



            /*
             * Officer only sees lands
             * from their region.
             */

            lands =
                lands.filter(
                    land =>
                        land.regionId ===
                        identity.regionId
                );


            /*
             * Officer only sees requests
             * connected to their region.
             */

            requests =
                requests.filter(
                    request =>
                        request.regionId ===
                        identity.regionId
                );
        }

        /*
 * ---------------------------------------------------------
 * REMOVE DOCUMENT EVENTS FROM AUDIT
 * ---------------------------------------------------------
 *
 * Documents are handled in the Documents section.
 * They are intentionally NOT part of the Audit overview
 * or detailed Audit trail.
 */

events =
    events.filter(
        event => {

            const action =
                String(
                    event.action || ""
                ).toUpperCase();

            const entityType =
                String(
                    event.entityType || ""
                ).toUpperCase();


            return !(
                action.includes("DOCUMENT") ||
                entityType === "DOCUMENT"
            );
        }
    );


        /*
 * ---------------------------------------------------------
 * REAL COUNTS
 * ---------------------------------------------------------
 *
 * IMPORTANT:
 *
 * These counts are calculated from the SAME
 * region-filtered audit events that are shown
 * in the detailed audit trail.
 *
 * This keeps:
 *
 *     Overview count
 *            =
 *     View Audit records
 *
 * ---------------------------------------------------------
 */


/*
 * LAND REGISTERED
 *
 * Count unique land IDs which have a
 * LAND_REGISTERED audit event.
 */

const registeredLandIds =
    new Set(

        events

            .filter(
                event =>
                    event.action ===
                    "LAND_REGISTERED"
            )

            .map(
                event =>

                    event.details?.landId ||

                    event.details?.land_id ||

                    event.landId ||

                    event.entityId
            )

            .filter(Boolean)

    );


const registeredCount =
    registeredLandIds.size;


/*
 * LAND ALLOCATED
 *
 * Count unique lands which have a
 * LAND_ALLOCATED audit event.
 */

const allocatedLandIds =
    new Set(

        events

            .filter(
                event =>
                    event.action ===
                    "LAND_ALLOCATED"
            )

            .map(
                event =>

                    event.details?.landId ||

                    event.details?.land_id ||

                    event.landId ||

                    event.entityId
            )

            .filter(Boolean)

    );


const allocatedCount =
    allocatedLandIds.size;


/*
 * LAND TRANSFERRED
 *
 * Your current transfer workflow can record
 * the completion as REQUEST_APPROVED for an
 * OWNERSHIP_TRANSFER request.
 *
 * Count unique transfer requests/lands,
 * NOT individual audit events.
 */

const transferredIds =
    new Set(

        events

            .filter(
                event => {

                    /*
                     * Direct transfer audit
                     */

                    if (
                        event.action ===
                        "TRANSFER_APPROVED"
                    ) {
                        return true;
                    }


                    /*
                     * Current ownership-transfer
                     * approval workflow.
                     */

                    if (
                        event.action ===
                        "REQUEST_APPROVED"
                    ) {

                        const requestType =
                            String(

                                event.details?.requestType ||

                                event.details?.request_type ||

                                ""

                            )
                                .toUpperCase();


                        return (
                            requestType ===
                            "OWNERSHIP_TRANSFER"
                        );
                    }


                    return false;
                }
            )

            .map(
                event =>

                    event.details?.requestId ||

                    event.details?.request_id ||

                    event.requestId ||

                    event.details?.landId ||

                    event.details?.land_id ||

                    event.landId ||

                    event.entityId
            )

            .filter(Boolean)

    );


const transferredCount =
    transferredIds.size;


/*
 * REQUESTS
 *
 * DO NOT count:
 *
 * REQUEST_CREATED
 * REQUEST_ACCEPTED
 * REQUEST_REVIEWED
 * REQUEST_APPROVED
 *
 * separately.
 *
 * All of those can belong to ONE request.
 *
 * Therefore count unique request IDs.
 */

const requestIds =
    new Set(

        events

            .filter(
                event => {

                    if (
                        event.entityType ===
                        "LAND_REQUEST"
                    ) {
                        return true;
                    }


                    return (
                        event.action &&
                        (
                            event.action
                                .includes(
                                    "REQUEST"
                                )

                            ||

                            event.action
                                .includes(
                                    "REVIEW"
                                )
                        )
                    );
                }
            )

            .map(
                event =>

                    event.details?.requestId ||

                    event.details?.request_id ||

                    event.requestId ||

                    (
                        event.entityType ===
                        "LAND_REQUEST"
                            ? event.entityId
                            : null
                    )
            )

            .filter(Boolean)

    );


const requestCount =
    requestIds.size;

/* =========================================================
   REQUEST LIFECYCLE COUNTS
   ========================================================= */

const requestCreatedCount =
    events.filter(
        event =>
            String(
                event.action ||
                event.eventType ||
                ""
            ).toUpperCase() ===
            "REQUEST_CREATED"
    ).length;


const requestAcceptedCount =
    events.filter(
        event =>
            String(
                event.action ||
                event.eventType ||
                ""
            ).toUpperCase() ===
            "REQUEST_ACCEPTED"
    ).length;


const requestReviewedCount =
    events.filter(
        event =>
            String(
                event.action ||
                event.eventType ||
                ""
            ).toUpperCase() ===
            "REQUEST_REVIEWED"
    ).length;


const requestRejectedCount =
    events.filter(
        event =>
            String(
                event.action ||
                event.eventType ||
                ""
            ).toUpperCase() ===
            "REQUEST_REJECTED"
    ).length;


const requestApprovedCount =
    events.filter(
        event =>
            String(
                event.action ||
                event.eventType ||
                ""
            ).toUpperCase() ===
            "REQUEST_APPROVED"
    ).length;
/*
 * DOCUMENTS
 *
 * Count unique document IDs from the
 * audit trail.
 *
 * A single document can produce multiple
 * document-related audit events, so use
 * a Set instead of counting events.
 */


/*
 * COMPLETE AUDIT
 *
 * This remains the actual number of
 * audit events visible to this user.
 */

const totalAuditEvents =
    events.length;

        /*
         * ---------------------------------------------------------
         * RENDER AUDIT
         * ---------------------------------------------------------
         */

        renderAudit(
    events,
    {
        registeredCount,
        allocatedCount,
        transferredCount,

        requestCount,

        requestCreatedCount,
        requestAcceptedCount,
        requestReviewedCount,
        requestRejectedCount,
        requestApprovedCount,

        totalAuditEvents:
            events.length
    }
);


    } catch (error) {

        showError(
            "auditResults",
            error.message
        );
    }
}


/* =========================================================
   AUDIT RENDERING
   ========================================================= */

function renderAudit(
    events,
    counts
) {

    const container =
        $("auditResults");


    if (!container) {
        return;
    }


    if (!events.length) {

        container.innerHTML = `

            <div class="empty">

                <h3>
                    No audit events found
                </h3>

                <p>
                    No administrative events are
                    available for your current access level.
                </p>

            </div>

        `;

        return;
    }


    /*
     * Store the latest audit data.
     */

    window.currentAuditEvents =
        events;


    window.currentAuditCounts =
        counts;


    container.innerHTML = `

        <!-- =================================================
             AUDIT OVERVIEW
             ================================================= -->

        <section class="record">

            <div class="record-head">

                <div>

                    <span class="eyebrow">
                        AUDIT OVERVIEW
                    </span>

                    <h2>
                        System Activity Summary
                    </h2>

                    <p class="record-sub">
                        Current system activity based on
                        the latest registry data.
                    </p>

                </div>

            </div>


            <div class="grid">


                <!-- LAND REGISTERED -->

                <div class="record">

                    <span class="eyebrow">
                        LAND REGISTERED
                    </span>

                    <h3>
                        ${counts.registeredCount}
                    </h3>

                    <button
                        class="btn secondary"
                        type="button"
                        onclick="
                            filterAuditCategory(
                                'registered'
                            )
                        "
                    >
                        View Audit
                    </button>

                </div>


                <!-- LAND ALLOCATED -->

                <div class="record">

                    <span class="eyebrow">
                        LAND ALLOCATED
                    </span>

                    <h3>
                        ${counts.allocatedCount}
                    </h3>

                    <button
                        class="btn secondary"
                        type="button"
                        onclick="
                            filterAuditCategory(
                                'allocated'
                            )
                        "
                    >
                        View Audit
                    </button>

                </div>


                <!-- LAND TRANSFERRED -->

                <div class="record">

                    <span class="eyebrow">
                        LAND TRANSFERRED
                    </span>

                    <h3>
                        ${counts.transferredCount}
                    </h3>

                    <button
                        class="btn secondary"
                        type="button"
                        onclick="
                            filterAuditCategory(
                                'transferred'
                            )
                        "
                    >
                        View Audit
                    </button>

                </div>


                <!-- REQUESTS -->

<div class="record audit-request-summary">

    <span class="eyebrow">
        REQUESTS
    </span>

    <h3>
        ${counts.requestCount}
    </h3>

    <p class="record-sub">
        Request lifecycle activity
    </p>


    <div class="audit-request-actions">

        ${
            identity.role ===
            "SUPERVISORY_AUTHORITY"

                ? `

                    <button
                        class="audit-request-box"
                        type="button"
                        onclick="
                            filterAuditCategory(
                                'request-created'
                            )
                        "
                    >
                        <span>
                            CREATED
                        </span>

                        <strong>
                            ${counts.requestCreatedCount}
                        </strong>
                    </button>


                    <button
                        class="audit-request-box"
                        type="button"
                        onclick="
                            filterAuditCategory(
                                'request-accepted'
                            )
                        "
                    >
                        <span>
                            ACCEPTED
                        </span>

                        <strong>
                            ${counts.requestAcceptedCount}
                        </strong>
                    </button>

                `
                : ""
        }


        <button
            class="audit-request-box"
            type="button"
            onclick="
                filterAuditCategory(
                    'request-reviewed'
                )
            "
        >
            <span>
                REVIEWED
            </span>

            <strong>
                ${counts.requestReviewedCount}
            </strong>
        </button>


        <button
            class="audit-request-box"
            type="button"
            onclick="
                filterAuditCategory(
                    'request-rejected'
                )
            "
        >
            <span>
                REJECTED
            </span>

            <strong>
                ${counts.requestRejectedCount}
            </strong>
        </button>


        <button
            class="audit-request-box"
            type="button"
            onclick="
                filterAuditCategory(
                    'request-approved'
                )
            "
        >
            <span>
                APPROVED
            </span>

            <strong>
                ${counts.requestApprovedCount}
            </strong>
        </button>

    </div>

</div>

                <!-- COMPLETE AUDIT -->

                <div class="record">

                    <span class="eyebrow">
                        COMPLETE AUDIT
                    </span>

                    <h3>
                        ${counts.totalAuditEvents}
                    </h3>

                    <button
                        class="btn secondary"
                        type="button"
                        onclick="
                            filterAuditCategory(
                                'all'
                            )
                        "
                    >
                        View All
                    </button>

                </div>


            </div>

        </section>


        <!-- =================================================
             DETAILED AUDIT TRAIL
             ================================================= -->

        <section>

            <div class="record-head">

                <div>

                    <span class="eyebrow">
                        DETAILED AUDIT TRAIL
                    </span>

                    <h2 id="auditFilterTitle">
                        All Administrative Events
                    </h2>

                    <p class="record-sub">
                        Complete activity history for your
                        current access level.
                    </p>

                </div>

            </div>


            <div id="auditEventList">

                ${
                    events
                        .map(
                            event =>
                                renderAuditEvent(
                                    event
                                )
                        )
                        .join("")
                }

            </div>

        </section>

    `;
}


/* =========================================================
   AUDIT CATEGORY FILTER
   ========================================================= */

function filterAuditCategory(
    category
) {

    const events =
        window.currentAuditEvents || [];


    let filteredEvents = [];

    let title =
        "All Administrative Events";


    switch (category) {


        case "registered":

            filteredEvents =
                events.filter(
                    event =>
                        event.action ===
                        "LAND_REGISTERED"
                );

            title =
                "Land Registration Audit";

            break;


        case "allocated":

            filteredEvents =
                events.filter(
                    event =>
                        event.action ===
                        "LAND_ALLOCATED"
                );

            title =
                "Land Allocation Audit";

            break;


        case "transferred":

            /*
             * Include both possible representations:
             *
             * 1. TRANSFER_APPROVED
             * 2. REQUEST_APPROVED for ownership transfer
             */

            filteredEvents =
                events.filter(
                    event => {

                        if (
                            event.action ===
                            "TRANSFER_APPROVED"
                        ) {
                            return true;
                        }


                        if (
                            event.action ===
                            "REQUEST_APPROVED"
                        ) {

                            const requestType =
                                String(
                                    event.details?.requestType ||
                                    event.details?.request_type ||
                                    ""
                                )
                                    .toUpperCase();


                            return (
                                requestType ===
                                "OWNERSHIP_TRANSFER"
                            );
                        }


                        return false;
                    }
                );

            title =
                "Land Transfer Audit";

            break;

        case "request-created":

    filteredEvents =
        events.filter(
            event =>
                String(
                    event.action ||
                    event.eventType ||
                    ""
                ).toUpperCase() ===
                "REQUEST_CREATED"
        );

    title =
        "Request Created Audit";

    break;


case "request-accepted":

    filteredEvents =
        events.filter(
            event =>
                String(
                    event.action ||
                    event.eventType ||
                    ""
                ).toUpperCase() ===
                "REQUEST_ACCEPTED"
        );

    title =
        "Request Accepted Audit";

    break;


case "request-reviewed":

    filteredEvents =
        events.filter(
            event =>
                String(
                    event.action ||
                    event.eventType ||
                    ""
                ).toUpperCase() ===
                "REQUEST_REVIEWED"
        );

    title =
        "Request Reviewed Audit";

    break;


case "request-rejected":

    filteredEvents =
        events.filter(
            event =>
                String(
                    event.action ||
                    event.eventType ||
                    ""
                ).toUpperCase() ===
                "REQUEST_REJECTED"
        );

    title =
        "Request Rejected Audit";

    break;


case "request-approved":

    filteredEvents =
        events.filter(
            event =>
                String(
                    event.action ||
                    event.eventType ||
                    ""
                ).toUpperCase() ===
                "REQUEST_APPROVED"
        );

    title =
        "Request Approved Audit";

    break;
        case "requests":

            filteredEvents =
                events.filter(
                    event =>
                        event.entityType ===
                            "LAND_REQUEST"

                        ||

                        (
                            event.action &&
                            (
                                event.action
                                    .includes(
                                        "REQUEST"
                                    )

                                ||

                                event.action
                                    .includes(
                                        "REVIEW"
                                    )
                            )
                        )
                );

            title =
                "Request Audit";

            break;


        case "all":

        default:

            filteredEvents =
                events;

            title =
                "All Administrative Events";

            break;
    }


    const list =
        $("auditEventList");


    const titleElement =
        $("auditFilterTitle");


    if (titleElement) {

        titleElement.textContent =
            title;
    }


    if (!list) {
        return;
    }


    if (!filteredEvents.length) {

        list.innerHTML = `

            <div class="empty">

                <h3>
                    No audit records found
                </h3>

                <p>
                    There are no audit events
                    available for this category.
                </p>

            </div>

        `;

        return;
    }


    list.innerHTML =
        filteredEvents
            .map(
                event =>
                    renderAuditEvent(
                        event
                    )
            )
            .join("");


    list.scrollIntoView({
        behavior: "smooth",
        block: "start"
    });
}
/* =========================================================
   AUDIT EVENT
   ========================================================= */


function renderAuditEvent(event) {

    let details = event.details || {};

    if (typeof details === "string") {
        try {
            details = JSON.parse(details);
        } catch {
            details = {
                reason: details
            };
        }
    }

    if (
        !details ||
        typeof details !== "object" ||
        Array.isArray(details)
    ) {
        details = {};
    }

    const performedBy =
        event.performedBy ||
        event.userId ||
        null;

    const landId =
        details.landId ||
        event.landId ||
        null;

    const requestId =
        details.requestId ||
        event.requestId ||
        null;

    const reason =
        details.reason ||
        event.description ||
        event.message ||
        null;

    const entitySummary = [
        event.entityType,
        event.entityId
    ]
        .filter(Boolean)
        .join(" Â· ");

    const summary =
        reason ||
        (
            entitySummary
                ? `${event.action || "Activity"} â€” ${entitySummary}`
                : event.action || "Administrative system activity."
        );

    return `
        <article class="record audit-card">

            <div class="record-head">

                <div>

                    <span class="eyebrow">
                        ${escapeHtml(
                            event.eventId ||
                            event.id ||
                            "AUDIT"
                        )}
                    </span>

                    <h3>
                        ${escapeHtml(
                            event.action ||
                            event.eventType ||
                            "System Activity"
                        )}
                    </h3>

                    <p class="record-sub">
                        ${escapeHtml(summary)}
                    </p>

                </div>

                <span class="chip">
                    ${escapeHtml(
                        formatDate(event.createdAt)
                    )}
                </span>

            </div>

            <div class="grid">

                ${
                    performedBy
                        ? gridValue(
                            "Performed By",
                            performedBy
                        )
                        : ""
                }

                ${
                    event.entityType
                        ? gridValue(
                            "Entity Type",
                            event.entityType
                        )
                        : ""
                }

                ${
                    event.entityId
                        ? gridValue(
                            "Entity ID",
                            event.entityId
                        )
                        : ""
                }

                ${
                    landId
                        ? gridValue(
                            "Land",
                            landId
                        )
                        : ""
                }

                ${
                    requestId
                        ? gridValue(
                            "Request",
                            requestId
                        )
                        : ""
                }

                ${
                    details.reason
                        ? gridValue(
                            "Reason",
                            details.reason
                        )
                        : ""
                }

                ${
                    event.role
                        ? gridValue(
                            "Role",
                            roleLabel(event.role)
                        )
                        : ""
                }

                ${
                    event.regionId
                        ? gridValue(
                            "Region",
                            regionLabel(event.regionId)
                        )
                        : ""
                }

                ${
                    event.ipAddress
                        ? gridValue(
                            "IP",
                            event.ipAddress
                        )
                        : ""
                }

            </div>

        </article>
    `;
}


/* =========================================================
   GENERIC ERROR DISPLAY
   ========================================================= */

function showError(
    containerId,
    message
) {

    const container =
        $(containerId);


    if (!container) {

        notify(
            message,
            "error"
        );

        return;
    }


    container.innerHTML = `

        <div class="empty error-state">

            <h3>
                Unable to load data
            </h3>

            <p>
                ${escapeHtml(
                    message ||
                    "An unexpected error occurred."
                )}
            </p>

        </div>

    `;
}


/* =========================================================
   REQUEST FORM RESET
   ========================================================= */

function resetRequestForm() {

    const form =
        $("requestForm");


    if (form) {

        form.reset();
    }


    handleRequestTypeChange();
}


/* =========================================================
   ALLOCATION FORM RESET
   ========================================================= */

function resetAllocationForm() {

    const form =
        $("allocationForm");


    if (form) {

        form.reset();
    }
}


/* =========================================================
   REGISTER FORM RESET
   ========================================================= */

function resetRegisterForm() {

    const form =
        $("registerForm");


    if (form) {

        form.reset();
    }


    if (
        identity?.role ===
        "LAND_ADMIN_OFFICER"
    ) {

        const regionInput =
            $("registerRegion");


        if (regionInput) {

            regionInput.value =
                regionLabel(
                    identity.regionId
                );
        }
    }
}


/* =========================================================
   PANEL HELPER
   ========================================================= */

function closePanel(
    id
) {

    hide(id);
}


/* =========================================================
   SEARCH EVENTS
   ========================================================= */

function setupSearchEvents() {

    const input =
        $("landSearchInput");


    if (!input) {
        return;
    }


    input.addEventListener(
        "keydown",
        event => {

            if (
                event.key ===
                "Enter"
            ) {

                event.preventDefault();

                searchLand();
            }
        }
    );
}


/* =========================================================
   WALLET EVENTS
   ========================================================= */



function setupWalletEvents() {
    if (!window.ethereum) {
        return;
    }

    // MetaMask account switching.
    window.ethereum.on(
        "accountsChanged",
        async accounts => {
            if (!accounts || !accounts.length) {
                logoutApplication();
                return;
            }

            const selectedWallet =
                accounts[0].toLowerCase();

            try {
                walletAddress = selectedWallet;

                const registered =
                    await loadIdentity();

                if (!registered) {
                    logoutApplication();

                    notify(
                        "The selected MetaMask account is not registered in this system.",
                        "error"
                    );

                    return;
                }

                const blockchainAvailable =
                    await loadBlockchain();

                if (!blockchainAvailable) {
                    logoutApplication();

                    notify(
                        "Blockchain connection is unavailable.",
                        "error"
                    );

                    return;
                }

                const networkMatches =
                    await verifyMetaMaskNetwork();

                if (!networkMatches) {
                    logoutApplication();

                    notify(
                        "Login cancelled because MetaMask is connected to an unsupported network.",
                        "warning"
                    );

                    return;
                }

                // Save only after successful signature.
                sessionStorage.setItem(
                    "lr_wallet",
                    selectedWallet
                );

                updateSessionUI();

                await initializeApplication();

                notify(
                    `Switched to ${identity.name}.`,
                    "success"
                );

            } catch (error) {
                console.error(
                    "Account change error:",
                    error
                );

                logoutApplication();

                notify(
                    error.message ||
                    "Account switching failed. You have been returned to Public mode.",
                    "error"
                );
            }
        }
    );

    // MetaMask network switching.
    window.ethereum.on(
        "chainChanged",
        async () => {
            const hadAuthenticatedSession =
                !!identity ||
                !!sessionStorage.getItem("lr_wallet");

            const blockchainAvailable =
                await loadBlockchain();

            const networkMatches =
                blockchainAvailable &&
                await verifyMetaMaskNetwork();

            if (!networkMatches) {
                if (hadAuthenticatedSession) {
                    logoutApplication();
                }

                notify(
                    "Unsupported MetaMask network. Switch back to Ganache (chain ID 1337) to continue.",
                    "warning"
                );

                return;
            }

            notify(
                "MetaMask is connected to the expected Ganache network.",
                "success"
            );
        }
    );
}

/* =========================================================
   RESTORE SESSION
   ========================================================= */


async function restoreSession() {
    const savedWallet =
        sessionStorage.getItem("lr_wallet");

    if (!savedWallet) {
        updateSessionUI();
        renderPublicDashboard();
        showPage("dashboard");
        return;
    }

    try {
        if (!window.ethereum) {
            throw new Error(
                "MetaMask is unavailable. Please reconnect your wallet."
            );
        }

        // Confirm that MetaMask still exposes the saved account.
        const accounts =
            await window.ethereum.request({
                method: "eth_accounts"
            });

        const savedWalletAddress =
            savedWallet.toLowerCase();

        const accountStillAvailable =
            Array.isArray(accounts) &&
            accounts.some(
                account =>
                    account.toLowerCase() ===
                    savedWalletAddress
            );

        if (!accountStillAvailable) {
            throw new Error(
                "The saved wallet is no longer selected in MetaMask."
            );
        }

        walletAddress =
            savedWalletAddress;

        // Confirm the wallet still has a registered identity.
        const registered =
            await loadIdentity();

        if (!registered) {
            throw new Error(
                "The saved wallet is no longer registered."
            );
        }

        // Check backend availability and current MetaMask chain.
        const blockchainAvailable =
            await loadBlockchain();

        if (!blockchainAvailable) {
            throw new Error(
                "Unable to connect to the blockchain."
            );
        }

        const networkMatches =
            await verifyMetaMaskNetwork();

        if (!networkMatches) {
            throw new Error(
                "Saved session rejected because MetaMask is on an unsupported network."
            );
        }

        // Restore the session only after all checks pass.
        updateSessionUI();

        await initializeApplication();

    } catch (error) {
        console.warn(
            "Session restoration rejected:",
            error.message
        );

        logoutApplication();

        notify(
            error.message ||
            "Session could not be restored. Please reconnect your wallet.",
            "warning"
        );
    }
}



/* =========================================================
   EVENT / FORM BINDINGS
   ========================================================= */

function setupBindings() {

    /*
     * Header
     */

    $("connectWalletBtn")
        ?.addEventListener(
            "click",
            connectWallet
        );


    $("logoutWalletBtn")
        ?.addEventListener(
            "click",
            logoutApplication
        );


    /*
     * Forms
     */

    $("registerForm")
        ?.addEventListener(
            "submit",
            registerLand
        );


    $("allocationForm")
        ?.addEventListener(
            "submit",
            allocateLand
        );


    $("requestForm")
        ?.addEventListener(
            "submit",
            createLandRequest
        );


    /*
     * Request type.
     */

    $("requestType")
        ?.addEventListener(
            "change",
            handleRequestTypeChange
        );

        /*
     * Request status filter.
     */
    $("requestStatusFilter")
        ?.addEventListener(
            "change",
            loadRequests
        );    


    /*
     * Land search.
     */

    setupSearchEvents();


    /*
     * MetaMask events.
     */

    setupWalletEvents();
    
    setupLandRegistrationValidation();

}


/* =========================================================
   INITIAL APPLICATION LOAD
   ========================================================= */

document.addEventListener(
    "DOMContentLoaded",
    async () => {

        try {

            setupBindings();


            /*
             * Start with the public UI.
             */

            updateSessionUI();

            renderPublicDashboard();


            /*
             * Check blockchain availability.
             */

            await loadBlockchain();


            /*
             * Restore a previous authenticated
             * session if one exists.
             */

            await restoreSession();


        } catch (error) {

            console.error(
                "Application initialization error:",
                error
            );


            notify(
                "Application initialization failed.",
                "error"
            );
        }
    }
);
/* =========================================================
   GLOBAL COMPATIBILITY HELPERS
   ========================================================= */

/*
 * Some buttons in the existing HTML may call these
 * functions directly through onclick handlers.
 *
 * Keep these wrappers so the existing HTML does not
 * need to be replaced.
 */


/* =========================================================
   DASHBOARD NAVIGATION
   ========================================================= */

function openDashboard() {

    showPage("dashboard");
}


function openLands() {

    showPage("lands");
}


function openRequests() {

    showPage("requests");
}


function openDocuments() {

    showPage("documents");
}


function openHistory() {

    showPage("history");
}


function openAudit() {

    showPage("audit");
}


/* =========================================================
   PUBLIC SEARCH RESET
   ========================================================= */

function clearLandSearch() {

    const input =
        $("landSearchInput");


    if (input) {

        input.value = "";
    }


    if ($("landResults")) {

        $("landResults").innerHTML = `

            <div class="empty">

                <h3>
                    Search the land registry
                </h3>

                <p>
                    Enter a Land ID or Survey Number
                    to search for a specific record.
                </p>

            </div>

        `;
    }
}


/* =========================================================
   REQUEST LAND SELECTION
   ========================================================= */

function setRequestLand(
    landId
) {

    const input =
        $("requestLandId");


    if (input) {

        input.value =
            landId;
    }


    showPage(
        "requests"
    );
}


/* =========================================================
   REQUEST PANEL
   ========================================================= */

function openRequestPanel() {

    if (
        identity?.role !==
        "CITIZEN"
    ) {

        notify(
            "Only citizens can create land requests.",
            "error"
        );

        return;
    }


    show(
        "requestPanel"
    );


    configureRequestForm();
}


function closeRequestPanel() {

    hide(
        "requestPanel"
    );


    resetRequestForm();
}


/* =========================================================
   REGISTER LAND PANEL
   ========================================================= */

function closeRegisterPanel() {

    hide(
        "registerLandPanel"
    );


    resetRegisterForm();
}


/* =========================================================
   ALLOCATION PANEL
   ========================================================= */

function closeAllocationPanel() {

    hide(
        "allocationPanel"
    );


    resetAllocationForm();
}


/* =========================================================
   DOCUMENT ACCESS HELPERS
   ========================================================= */

function viewLandDocuments(
    landId
) {

    loadDocumentsForLand(
        landId
    );
}


/* =========================================================
   HISTORY ACCESS
   ========================================================= */

function viewLandHistory(
    landId
) {

    loadHistoryFor(
        landId
    );
}


/* =========================================================
   ROLE CHECK HELPERS
   ========================================================= */

function isCitizen() {

    return (
        identity?.role ===
        "CITIZEN"
    );
}


function isOfficer() {

    return (
        identity?.role ===
        "LAND_ADMIN_OFFICER"
    );
}


function isSupervisor() {

    return (
        identity?.role ===
        "SUPERVISORY_AUTHORITY"
    );
}


function isAuthenticated() {

    return !!identity;
}


/* =========================================================
   CURRENT USER
   ========================================================= */

function getCurrentUserId() {

    return identity?.userId ||
        null;
}


function getCurrentRegionId() {

    return identity?.regionId ||
        null;
}


/* =========================================================
   LAND ACCESS CHECK
   ========================================================= */

function canAccessLand(
    land
) {

    if (!land) {
        return false;
    }


    /*
     * Supervisor:
     * system-wide access.
     */

    if (
        isSupervisor()
    ) {

        return true;
    }


    /*
     * Officer:
     * regional access.
     */

    if (
        isOfficer()
    ) {

        return (
            land.regionId ===
            identity.regionId
        );
    }


    /*
     * Citizen:
     * own land only.
     */

    if (
        isCitizen()
    ) {

        return (
            land.currentOwnerId ===
            identity.userId
        );
    }


    /*
     * Public:
     * only search results are displayed.
     */

    return true;
}


/* =========================================================
   REQUEST ACCESS CHECK
   ========================================================= */

function canAccessRequest(
    request
) {

    if (!identity || !request) {
        return false;
    }


    if (
        isSupervisor()
    ) {

        return true;
    }


    if (
        isOfficer()
    ) {

        return (
            request.regionId ===
            identity.regionId
        );
    }


    if (
        isCitizen()
    ) {

        return (

            request.requesterId ===
                identity.userId ||

            request.sellerId ===
                identity.userId ||

            request.buyerId ===
                identity.userId
        );
    }


    return false;
}


/* =========================================================
   SAFE OPEN LAND
   ========================================================= */

async function openLand(
    landId
) {

    try {

        const result =
            await api(
                `/lands/${encodeURIComponent(
                    landId
                )}`
            );


        const land =
            extractData(
                result
            );


        if (!canAccessLand(land)) {

            notify(
                "You do not have permission to view this land record.",
                "error"
            );

            return;
        }


        renderLands(
            [land]
        );


        showPage(
            "lands"
        );


    } catch (error) {

        notify(
            error.message,
            "error"
        );
    }
}


/* =========================================================
   SAFE OPEN REQUEST
   ========================================================= */

async function openRequest(
    requestId
) {

    if (!identity) {

        notify(
            "Authentication is required.",
            "error"
        );

        return;
    }


    const request =
        currentRequests.find(
            item =>
                item.requestId ===
                requestId
        );


    if (!request) {

        notify(
            "Request not found.",
            "error"
        );

        return;
    }


    if (
        !canAccessRequest(
            request
        )
    ) {

        notify(
            "You do not have permission to view this request.",
            "error"
        );

        return;
    }


    viewRequestDetails(
        requestId
    );
}


/* =========================================================
   REFRESH EVERYTHING
   ========================================================= */

async function refreshApplication() {

    if (!identity) {

        await loadBlockchain();

        renderPublicDashboard();

        return;
    }


    try {

        await loadBlockchain();

        await loadDashboard();

        await loadRequests();

        await loadDocuments();


        if (
            isOfficer() ||
            isSupervisor()
        ) {

            await loadAudit();
        }


        notify(
            "Application data refreshed.",
            "success"
        );


    } catch (error) {

        notify(
            error.message,
            "error"
        );
    }
}


/* =========================================================
   PUBLIC MODE
   ========================================================= */

function enterPublicMode() {

    identity = null;
    authToken = null;

    walletAddress = null;


    updateSessionUI();

    renderPublicDashboard();

    showPage(
        "dashboard"
    );
}


/* =========================================================
   NETWORK LABEL
   ========================================================= */

function blockchainNetworkLabel() {

    if (!blockchainStatus) {

        return "Offline";
    }


    if (
        blockchainStatus.networkMatches ===
        false
    ) {

        return "Network mismatch";
    }


    return "Ganache";
}


/* =========================================================
   DEBUG INFORMATION
   ========================================================= */

function getApplicationState() {

    return {

        walletAddress,

        identity,

        blockchainStatus,

        currentLands,

        currentRequests
    };
}


/* =========================================================
   DEVELOPMENT CONSOLE
   ========================================================= */

window.landRegistryApp = {

    connectWallet,

    logoutApplication,

    searchLand,

    loadAllLands,

    loadDashboard,

    loadRequests,

    loadDocuments,

    loadAudit,

    loadHistoryFor,

    startRequest,

    createLandRequest,

    acceptRequest,

    reviewRequest,

    approveRequest,

    rejectRequest,

    openRegister,

    registerLand,

    openAllocation,

    allocateLand,

    refreshApplication,

    getApplicationState,

    blockchainNetworkLabel

};


/* =========================================================
   FINAL SAFETY INITIALIZATION
   ========================================================= */

/*
 * Prevent accidental browser errors when a UI element
 * references an optional function.
 */

window.searchLand =
    searchLand;

window.loadAllLands =
    loadAllLands;

window.loadHistoryFor =
    loadHistoryFor;

window.loadHistoryFromInput =
    loadHistoryFromInput;

window.startRequest =
    startRequest;

window.acceptRequest =
    acceptRequest;

window.reviewRequest =
    reviewRequest;

window.approveRequest =
    approveRequest;

window.rejectRequest =
    rejectRequest;

window.viewRequestDetails =
    viewRequestDetails;

window.loadDocumentsForRequest =
    loadDocumentsForRequest;

window.loadDocumentsForLand =
    loadDocumentsForLand;

window.openDocument =
    openDocument;

window.openIpfsDocument =
    openIpfsDocument;

window.openRegister =
    openRegister;

window.openAllocation =
    openAllocation;

window.showPage =
    showPage;

window.closePanel =
    closePanel;

window.closeRequestPanel =
    closeRequestPanel;

window.closeRegisterPanel =
    closeRegisterPanel;

window.closeAllocationPanel =
    closeAllocationPanel;

window.logoutApplication =
    logoutApplication;

window.connectWallet =
    connectWallet;
window.loadZoneManagement = loadZoneManagement;
window.viewGISZone = viewGISZone;
window.editGISZone = editGISZone;
window.deactivateGISZone = deactivateGISZone;

// =========================================================
// SUPERVISOR USER MANAGEMENT
// =========================================================


/* =========================================================
   GIS ZONE MANAGEMENT â€” SUPERVISOR
   ========================================================= */
let zoneMap = null;
let zoneDrawnItems = null;
let zoneGeoJSON = null;
let editingGISZoneId = null;

function initializeZoneMap() {
    const el = $("zoneMap");
    if (!el || typeof L === "undefined") {
        notify("Leaflet map library is unavailable.", "error");
        return;
    }
    if (zoneMap) {
        setTimeout(() => zoneMap.invalidateSize(), 120);
        return;
    }
    zoneMap = L.map("zoneMap", { preferCanvas: true, zoomControl: true }).setView(GIS_MAP_CENTER, GIS_MAP_ZOOM);
    ensureGISMapPanes(zoneMap);
    addGISBaseLayer(zoneMap, "zoneMapStatus");
    zoneDrawnItems = new L.FeatureGroup();
    zoneMap.addLayer(zoneDrawnItems);
    zoneMap.addControl(new L.Control.Draw({
        draw: {
            polygon: { allowIntersection: false, showArea: true, shapeOptions: { pane: "gisDrawingPane", color: "#0f766e", weight: 3, fillOpacity: 0.12 } },
            rectangle: false, circle: false, circlemarker: false, marker: false, polyline: false
        },
        edit: { featureGroup: zoneDrawnItems, remove: true }
    }));
    zoneMap.on(L.Draw.Event.CREATED, event => {
        zoneDrawnItems.clearLayers();
        zoneDrawnItems.addLayer(event.layer);
        updateZoneGeometry();
    });
    zoneMap.on(L.Draw.Event.EDITED, updateZoneGeometry);
    zoneMap.on(L.Draw.Event.DELETED, clearZoneGeometry);
    $("clearZoneMap")?.addEventListener("click", clearZoneMap);
    $("zoneRegionId")?.addEventListener("change", () => {
        drawSupervisorGISOverlays($("zoneRegionId").value);
    });
    setTimeout(() => zoneMap.invalidateSize(), 150);
}

function updateZoneGeometry() {
    if (!zoneDrawnItems || !zoneDrawnItems.getLayers().length) {
        return clearZoneGeometry();
    }

    zoneGeoJSON = zoneDrawnItems.getLayers()[0].toGeoJSON();
    $("zoneGeoJSON").value = JSON.stringify(zoneGeoJSON);

    if (typeof turf !== "undefined") {
        const areaSqm = turf.area(zoneGeoJSON);
        const [lng, lat] = turf.centroid(zoneGeoJSON).geometry.coordinates;
        const unit = $("zoneAreaUnit")?.value || "SQ_FT";

        $("zoneCalculatedArea").textContent =
            formatGISArea(areaSqm, unit);

        $("zoneCenterLat").textContent = lat.toFixed(7);
        $("zoneCenterLng").textContent = lng.toFixed(7);

        const maxZoneArea = Number($("zoneMaxArea")?.value);
        const conversionFactor = GIS_AREA_TO_SQM[unit];

        if (
            Number.isFinite(maxZoneArea) &&
            maxZoneArea > 0 &&
            conversionFactor &&
            areaSqm > maxZoneArea * conversionFactor
        ) {
            $("zoneMapStatus").textContent =
                "WARNING: Drawn zone exceeds the configured maximum area.";
            return;
        }
    }

    $("zoneMapStatus").textContent =
        "Zone boundary drawn — ready to create";
}

function clearZoneGeometry() {
    zoneGeoJSON = null;
    if ($("zoneGeoJSON")) $("zoneGeoJSON").value = "";
    if ($("zoneCalculatedArea")) $("zoneCalculatedArea").textContent = "â€”";
    if ($("zoneCenterLat")) $("zoneCenterLat").textContent = "â€”";
    if ($("zoneCenterLng")) $("zoneCenterLng").textContent = "â€”";
    if ($("zoneMapStatus")) $("zoneMapStatus").textContent = "Draw a polygon to define the zone";
}

function clearZoneMap() {
    zoneDrawnItems?.clearLayers();
    clearZoneGeometry();
}


async function loadZoneManagement() {
    const container = $("zoneTableContainer");

    if (!container) return;

    container.innerHTML =
        '<div class="empty"><h3>Loading zones...</h3></div>';

    try {
        const [regionResult, zoneResult] = await Promise.all([
            api("/users/regions"),
            api("/gis/zones")
        ]);

        const regions = extractArray(regionResult);
        const zones = extractArray(zoneResult);

        cachedGISZones = zones;

        const regionSelect = $("zoneRegionId");

        if (regionSelect) {
            const choices = regions.length
                ? regions
                : [
                    { regionId: "REGION-01", name: "Krishna" },
                    { regionId: "REGION-02", name: "NTR" }
                ];

            regionSelect.innerHTML =
                '<option value="">Select district</option>' +
                choices.map(region =>
                    `<option value="${escapeHtml(region.regionId || region.id)}">${escapeHtml(region.name || region.regionName || region.regionId || region.id)}</option>`
                ).join("");

            if (identity?.regionId) {
                regionSelect.value = identity.regionId;
                regionSelect.disabled = true;
            } else {
                regionSelect.disabled = false;

                if (!regionSelect.value && choices.length) {
                    regionSelect.value =
                        choices[0].regionId || choices[0].id;
                }
            }
        }

        if (!zones.length) {
            container.innerHTML =
                '<div class="empty"><h3>No zones created</h3><p>Create the first region zone using the form above.</p></div>';
        } else {
            container.innerHTML = `
                <div class="supervisor-user-table-wrap">
                    <table class="supervisor-user-table">
                        <thead>
                            <tr>
                                <th>Zone</th>
                                <th>District</th>
                                <th>Land type</th>
                                <th>Lease policy</th>
                                <th>Actual Zone Area</th>
                                <th>Maximum Zone Area</th>
                                <th>Minimum Parcel Area</th>
                                <th>Maximum Parcel Area</th>
                                <th>Status</th>
                                <th>Geometry</th>
                                <th>Actions</th>
                            </tr>
                        </thead>
                        <tbody>
                            ${zones.map(zone => `
                                <tr>
                                    <td>
                                        <strong>${escapeHtml(zone.zoneName)}</strong>
                                        <br>
                                        <small>${escapeHtml(zone.zoneId)}</small>
                                    </td>
                                    <td>${escapeHtml(regionLabel(zone.regionId))}</td>
                                    <td>${escapeHtml(zone.allowedLandType)}</td>
                                    <td>
                                        <span class="status-pill">
                                            ${escapeHtml(zone.leasePolicy)}
                                        </span>
                                    </td>
                                    <td>
                                        ${Number(zone.actualAreaSqm) > 0
                                            ? escapeHtml(formatGISArea(Number(zone.actualAreaSqm), "ACRE"))
                                            : "Unavailable"}
                                    </td>
                                    <td>
                                        ${Number(zone.maxZoneAreaSqm) > 0
                                            ? escapeHtml(formatGISArea(Number(zone.maxZoneAreaSqm), "ACRE"))
                                            : "Not configured"}
                                    </td>
                                    <td>
                                        ${Number(zone.minParcelAreaSqm) > 0
                                            ? escapeHtml(formatGISArea(Number(zone.minParcelAreaSqm), "ACRE"))
                                            : "Not configured"}
                                    </td>
                                    <td>
                                        ${Number(zone.maxParcelAreaSqm) > 0
                                            ? escapeHtml(formatGISArea(Number(zone.maxParcelAreaSqm), "ACRE"))
                                            : "Not configured"}
                                    </td>
                                    <td>${escapeHtml(zone.status)}</td>
                                    <td>
                                        v${escapeHtml(zone.geometryVersion || 1)}
                                        · ${escapeHtml(String(zone.geometryHash || "").slice(0, 12))}…
                                    </td>
                                    <td>
                                        <button class="btn secondary" type="button" onclick="viewGISZone('${escapeHtml(zone.zoneId)}')">View</button>
                                        ${zone.status === "ACTIVE" ? `<button class="btn secondary" type="button" onclick="editGISZone('${escapeHtml(zone.zoneId)}')">Edit</button>` : ""}
                                        ${zone.status === "ACTIVE" ? `<button class="btn danger" type="button" onclick="deactivateGISZone('${escapeHtml(zone.zoneId)}')">Deactivate</button>` : ""}
                                    </td>
                                </tr>
                            `).join("")}
                        </tbody>
                    </table>
                </div>
            `;
        }

        initializeZoneMap();

        if (zoneMap) {
            const selectedRegionId =
                $("zoneRegionId")?.value || null;

            await drawSupervisorGISOverlays(selectedRegionId);
        }

    } catch (error) {
        container.innerHTML = `
            <div class="empty">
                <h3>Unable to load zones</h3>
                <p>${escapeHtml(error.message)}</p>
            </div>
        `;
    }
}



function viewGISZone(zoneId) {
    const zone = cachedGISZones.find(item => item.zoneId === zoneId);
    if (!zone) return notify("Zone record is no longer available. Refresh the register.", "error");
    initializeZoneMap();
    if (!zoneMap || !zoneDrawnItems) return;
    zoneDrawnItems.clearLayers();
    const layer = L.geoJSON(zone.geojson).getLayers()[0];
    if (!layer) return notify("This zone has invalid stored geometry.", "error");
    layer.setStyle?.({ color: "#0f766e", weight: 3, fillOpacity: 0.18 });
    zoneDrawnItems.addLayer(layer);
    zoneGeoJSON = layer.toGeoJSON();
    $("zoneGeoJSON").value = JSON.stringify(zoneGeoJSON);
    updateZoneGeometry();
    const bounds = layer.getBounds?.();
    if (bounds?.isValid()) zoneMap.fitBounds(bounds, { padding: [24, 24], maxZoom: 16 });
    $("zoneMapStatus").textContent = `Viewing ${zone.zoneName} — use Edit to modify it`;
    $("zoneMap")?.scrollIntoView({ behavior: "smooth", block: "center" });
}

function editGISZone(zoneId) {
    const zone = cachedGISZones.find(item => item.zoneId === zoneId);
    if (!zone || zone.status !== "ACTIVE") return notify("Only active zones can be edited.", "error");
    initializeZoneMap();
    if (!zoneMap || !zoneDrawnItems) return notify("Zone map is unavailable.", "error");

    editingGISZoneId = zone.zoneId;
    $("zoneRegionId").value = zone.regionId;
    $("zoneRegionId").disabled = true;
    $("zoneName").value = zone.zoneName || "";
    $("zoneAllowedLandType").value = zone.allowedLandType || "";
    $("zoneLeasePolicy").value = zone.leasePolicy || "ALLOWED";
    $("zoneAreaUnit").value = "ACRE";
    $("zoneMaxArea").value = (Number(zone.maxZoneAreaSqm) / GIS_AREA_TO_SQM.ACRE).toFixed(4).replace(/\.?0+$/, "");
    $("zoneMinParcelArea").value = Number(zone.minParcelAreaSqm) > 0
        ? (Number(zone.minParcelAreaSqm) / GIS_AREA_TO_SQM.ACRE).toFixed(4).replace(/\.?0+$/, "")
        : "0";
    $("zoneMaxParcelArea").value = (Number(zone.maxParcelAreaSqm) / GIS_AREA_TO_SQM.ACRE).toFixed(4).replace(/\.?0+$/, "");

    zoneDrawnItems.clearLayers();
    const layer = L.geoJSON(zone.geojson).getLayers()[0];
    if (!layer) return notify("This zone has invalid stored geometry.", "error");
    layer.setStyle?.({ color: "#0f766e", weight: 3, fillOpacity: 0.18 });
    zoneDrawnItems.addLayer(layer);
    updateZoneGeometry();
    const bounds = layer.getBounds?.();
    if (bounds?.isValid()) zoneMap.fitBounds(bounds, { padding: [24, 24], maxZoom: 16 });

    const button = $("createZoneButton");
    if (button) button.textContent = "Save Zone Changes";
    $("zoneMapStatus").textContent = `Editing ${zone.zoneName} — adjust its boundary or settings, then save`;
    $("zoneCreateForm")?.scrollIntoView({ behavior: "smooth", block: "start" });
}

async function deactivateGISZone(zoneId) {
    const zone = cachedGISZones.find(item => item.zoneId === zoneId);
    if (!zone) return notify("Zone record is no longer available. Refresh the register.", "error");
    if (!confirm(`Deactivate zone “${zone.zoneName}”? This retains its database record and audit history. Zones with linked parcels or leases cannot be deactivated.`)) return;
    try {
        await api(`/gis/zones/${encodeURIComponent(zoneId)}`, { method: "DELETE" });
        notify(`Zone ${zone.zoneName} was deactivated. Its record was retained.`, "success");
        await loadZoneManagement();
    } catch (error) {
        notify(error.message, "error");
    }
}

function resetGISZoneEditor() {
    editingGISZoneId = null;
    const region = $("zoneRegionId");
    if (region) region.disabled = Boolean(identity?.regionId);
    const button = $("createZoneButton");
    if (button) button.textContent = "Create GIS Zone";
    clearZoneMap();
}

async function submitZoneCreation(event) {
    event.preventDefault();

    const geojson = $("zoneGeoJSON")?.value;

    if (!geojson) {
        notify("Draw the zone boundary on the map first.", "error");
        return;
    }

    const regionId = $("zoneRegionId")?.value;
    const zoneName = $("zoneName")?.value.trim();
    const allowedLandType = $("zoneAllowedLandType")?.value;
    const leasePolicy = $("zoneLeasePolicy")?.value;

    const maxZoneArea = Number($("zoneMaxArea")?.value);
    const minParcelArea = Number($("zoneMinParcelArea")?.value);
    const maxParcelArea = Number($("zoneMaxParcelArea")?.value);
    const areaUnit = $("zoneAreaUnit")?.value || "SQ_FT";

    if (!regionId || !zoneName) {
        notify("Select a district and enter a zone name.", "error");
        return;
    }

    if (
        !Number.isFinite(maxZoneArea) ||
        !Number.isFinite(minParcelArea) ||
        !Number.isFinite(maxParcelArea) ||
        maxZoneArea <= 0 ||
        minParcelArea <= 0 ||
        maxParcelArea <= 0
    ) {
        notify("Enter positive maximum zone, minimum parcel and maximum parcel areas.", "error");
        return;
    }

    const conversionFactor = GIS_AREA_TO_SQM[areaUnit];

    if (!conversionFactor) {
        notify("Invalid area unit selected.", "error");
        return;
    }

    const maxZoneAreaSqm = maxZoneArea * conversionFactor;
    const minParcelAreaSqm = minParcelArea * conversionFactor;
    const maxParcelAreaSqm = maxParcelArea * conversionFactor;

    if (minParcelAreaSqm > maxParcelAreaSqm) {
        notify("Minimum parcel area cannot exceed maximum parcel area.", "error");
        return;
    }

    if (maxParcelAreaSqm > maxZoneAreaSqm) {
        notify("Maximum parcel area cannot exceed maximum zone area.", "error");
        return;
    }


    // -----------------------------------------
    // ACTUAL DRAWN ZONE AREA VALIDATION
    // -----------------------------------------

    let drawnZoneAreaSqm;

    try {
        const parsedGeometry = JSON.parse(geojson);

        if (typeof turf === "undefined") {
            throw new Error("Turf geometry library is unavailable.");
        }

        drawnZoneAreaSqm = turf.area(parsedGeometry);

        // Early client-side feedback: a supervisor's new/edited zone must fit
        // entirely inside the district selected in the form. The backend repeats
        // this check and remains authoritative.
        const selectedLGD = GIS_REGION_LGD[regionId];
        const districtFeature = zoneMap?._gisDistrictFeatures?.find(
            feature => Number(feature?.properties?.district_lgd) === selectedLGD
        );
        if (!districtFeature) {
            throw new Error("The selected district boundary is unavailable. Reload the map before saving.");
        }
        if (!turf.booleanWithin(parsedGeometry, districtFeature)) {
            throw new Error("Zone boundary must be completely inside the selected district.");
        }

    } catch (error) {
        notify(
            error.message || "Unable to calculate the drawn zone area.",
            "error"
        );
        return;
    }

    if (
        !Number.isFinite(drawnZoneAreaSqm) ||
        drawnZoneAreaSqm <= 0
    ) {
        notify("Drawn zone has an invalid area.", "error");
        return;
    }

    if (drawnZoneAreaSqm > maxZoneAreaSqm) {
        notify(
            "Drawn zone exceeds the configured maximum zone area.",
            "error"
        );
        return;
    }

    if (minParcelAreaSqm > drawnZoneAreaSqm) {
        notify(
            "Minimum parcel area cannot exceed the actual drawn zone area.",
            "error"
        );
        return;
    }

    const button = $("createZoneButton");

    if (!button) {
        notify("Create zone button was not found.", "error");
        return;
    }

    const payload = {
        regionId,
        zoneName,
        allowedLandType,
        leasePolicy,
        maxZoneAreaSqm,
        minParcelAreaSqm,
        maxParcelAreaSqm,
        geojson
    };

    button.disabled = true;

    try {
        const wasEditing = Boolean(editingGISZoneId);
        const endpoint = wasEditing
            ? `/gis/zones/${encodeURIComponent(editingGISZoneId)}`
            : "/gis/zones";
        const result = await api(endpoint, {
            method: wasEditing ? "PATCH" : "POST",
            body: JSON.stringify(payload)
        });

        const zone = extractData(result);
        notify(
            wasEditing
                ? `Zone ${zone?.zoneName || zoneName} updated successfully.`
                : `Zone ${zone?.zoneName || zoneName} created successfully.`,
            "success"
        );

        $("zoneCreateForm")?.reset();
        resetGISZoneEditor();
        await loadZoneManagement();

    } catch (error) {
        notify(error.message, "error");

    } finally {
        button.disabled = false;
    }
}


// =========================================================
// LEASE MANAGEMENT â€” SUPERVISORY AUTHORITY
// =========================================================


async function loadLeaseFormOptions() {
    const [landResult, citizenResult, zoneResult] = await Promise.all([
        api("/lands"),
        api("/users/citizens"),
        api("/gis/zones")
    ]);
    const lands = extractArray(landResult);
    const citizens = extractArray(citizenResult);
    const zones = extractArray(zoneResult).filter(z => z.status === "ACTIVE" && z.leasePolicy === "ALLOWED");
    const fill = (id, first, rows, valueFn, labelFn) => {
        const select = $(id);
        if (!select) return;
        const previous = select.value;
        select.innerHTML = `<option value="">${first}</option>` + rows.map(row =>
            `<option value="${escapeHtml(valueFn(row))}">${escapeHtml(labelFn(row))}</option>`
        ).join("");
        if (rows.some(row => valueFn(row) === previous)) select.value = previous;
    };
    fill("leaseLandId", "Select registered land", lands.filter(l => l.zoneId && ["AVAILABLE","ALLOCATED"].includes(String(l.status || "").toUpperCase())), l => l.landId, l => `${l.landId} Â· ${l.surveyNumber || ""}`);
    fill("leaseZoneId", "Select active lease-enabled zone", zones, z => z.zoneId, z => `${z.zoneName} Â· ${regionLabel(z.regionId)}`);
    fill("leaseLesseeId", "Select active citizen", citizens, c => c.userId, c => `${c.userId} Â· ${c.name || "Citizen"}`);
}

async function loadLeaseManagement() {
    const container = $("leaseTableContainer");
    if (!container) return;
    container.innerHTML = '<div class="empty"><h3>Loading leases</h3><p>Please wait.</p></div>';
    try {
        await loadLeaseFormOptions();
        const result = await api("/gis/leases");
        const leases = extractArray(result);
        if (!leases.length) {
            container.innerHTML = '<div class="empty"><h3>No leases yet</h3><p>Approved leases will appear here.</p></div>';
            return;
        }
        container.innerHTML = `<div class="supervisor-user-table-wrap"><table class="supervisor-user-table">
          <thead><tr><th>Lease</th><th>Land</th><th>Lessee</th><th>Period</th><th>Status</th><th>Actions</th></tr></thead>
          <tbody>${leases.map(lease => `<tr>
            <td>${escapeHtml(lease.leaseId)}</td>
            <td>${escapeHtml(lease.landId)}<br><small>${escapeHtml(lease.zoneName || lease.zoneId || "")}</small></td>
            <td>${escapeHtml(lease.lesseeId)}</td>
            <td>${escapeHtml(String(lease.startDate || "").slice(0,10))}<br>to ${escapeHtml(String(lease.endDate || "").slice(0,10))}</td>
            <td>${escapeHtml(lease.status)}</td>
            <td class="lease-actions">
              ${lease.status === "ACTIVE" ? `<button class="btn small secondary" onclick="renewLeaseRecord('${escapeHtml(lease.leaseId)}','${escapeHtml(String(lease.expiresAt || lease.endDate || ""))}')">Renew</button> <button class="btn small danger" onclick="terminateLeaseRecord('${escapeHtml(lease.leaseId)}')">Terminate</button>` : ""}
              ${lease.status === "EXPIRED_PENDING_FINALIZATION" ? `<button class="btn small secondary" onclick="finalizeLeaseRecord('${escapeHtml(lease.leaseId)}')">Finalize expiry</button>` : ""}
            </td>
          </tr>`).join("")}</tbody></table></div>`;
    } catch (error) {
        container.innerHTML = `<div class="empty"><h3>Unable to load leases</h3><p>${escapeHtml(error.message)}</p></div>`;
    }
}

async function submitLeaseCreation(event) {
    event.preventDefault();
    const payload = {
        landId: $("leaseLandId").value.trim(),
        zoneId: $("leaseZoneId").value.trim(),
        lesseeId: $("leaseLesseeId").value.trim(),
        startDate: $("leaseStartDate").value,
        endDate: $("leaseEndDate").value
    };
    const button = $("createLeaseButton");
    button.disabled = true;
    try {
        await api("/gis/leases", { method: "POST", body: JSON.stringify(payload) });
        notify("Lease created and recorded on the blockchain.", "success");
        $("leaseCreateForm").reset();
        await loadLeaseManagement();
    } catch (error) { notify(error.message, "error"); }
    finally { button.disabled = false; }
}

async function renewLeaseRecord(leaseId, previousEndDate) {
    const endDate = prompt("Enter the new lease end date (YYYY-MM-DD):");
    if (!endDate) return;
    try {
        await api(`/gis/leases/${encodeURIComponent(leaseId)}/renew`, {
            method: "POST", body: JSON.stringify({ startDate: previousEndDate, endDate })
        });
        notify("Renewal created as a new linked lease.", "success");
        await loadLeaseManagement();
    } catch (error) { notify(error.message, "error"); }
}

async function terminateLeaseRecord(leaseId) {
    const reason = prompt("Enter the reason for early lease termination:");
    if (!reason || !reason.trim()) return;
    try {
        await api(`/gis/leases/${encodeURIComponent(leaseId)}/terminate`, {
            method: "POST", body: JSON.stringify({ reason: reason.trim() })
        });
        notify("Lease terminated and blockchain record updated.", "success");
        await loadLeaseManagement();
    } catch (error) { notify(error.message, "error"); }
}

async function finalizeLeaseRecord(leaseId) {
    try {
        await api(`/gis/leases/${encodeURIComponent(leaseId)}/finalize-expiry`, { method: "POST", body: "{}" });
        notify("Lease expiry finalized.", "success");
        await loadLeaseManagement();
    } catch (error) { notify(error.message, "error"); }
}

let supervisorUsers = [];
let supervisorRegions = [];

function updateSupervisorRegionField() {
    const role = $("supervisorUserRole")?.value;
    const regionField = $("supervisorRegionField");
    const regionSelect = $("supervisorUserRegion");

    if (!regionField || !regionSelect) return;

    const officer = role === "LAND_ADMIN_OFFICER";

    regionField.classList.toggle("hidden", !officer);
    regionSelect.required = officer;
}

async function loadUserManagement() {
    if (
        !identity ||
        identity.role !== "SUPERVISORY_AUTHORITY"
    ) {
        notify("Only the supervisory authority can manage users.", "error");
        showPage("dashboard");
        return;
    }

    const container = $("supervisorUserTableContainer");

    if (container) {
        container.innerHTML = `
            <div class="empty">
                <h3>Loading users...</h3>
                <p>Fetching registered accounts.</p>
            </div>
        `;
    }

    try {
        const [userResult, regionResult] = await Promise.all([
            api("/users"),
            api("/users/regions")
        ]);

        supervisorUsers = extractArray(userResult);
        supervisorRegions = extractArray(regionResult);

        renderSupervisorRegions();
        renderSupervisorUsers();

    } catch (error) {
        console.error("Supervisor user loading failed:", error);

        if (container) {
            container.innerHTML = `
                <div class="empty">
                    <h3>Unable to load users</h3>
                    <p>${escapeHtml(error.message)}</p>
                </div>
            `;
        }

        notify(error.message, "error");
    }
}

function renderSupervisorRegions() {
    const select = $("supervisorUserRegion");
    if (!select) return;

    if (!supervisorRegions.length) {
        select.innerHTML = `
            <option value="">No active regions available</option>
        `;
        return;
    }

    select.innerHTML = `
        <option value="">Select a region</option>
        ${supervisorRegions.map(region => `
            <option value="${escapeHtml(region.regionId)}">
                ${escapeHtml(region.name)}
            </option>
        `).join("")}
    `;
}

function renderSupervisorUsers() {
    const container = $("supervisorUserTableContainer");
    if (!container) return;

    const search = (
        $("supervisorUserSearch")?.value || ""
    ).trim().toLowerCase();

    const filtered = supervisorUsers.filter(user => {
        const searchable = [
            user.name,
            user.walletAddress,
            user.userId,
            user.role,
            user.regionName,
            user.regionId,
            user.status
        ].join(" ").toLowerCase();

        return searchable.includes(search);
    });

    if (!filtered.length) {
        container.innerHTML = `
            <div class="empty">
                <h3>No matching users</h3>
                <p>Try another search term or register a new account.</p>
            </div>
        `;
        return;
    }

    container.innerHTML = `
        <div class="supervisor-user-table-wrap">
          <table class="supervisor-user-table">
            <thead>
              <tr>
                <th>Name</th>
                <th>Wallet</th>
                <th>Role</th>
                <th>Region</th>
                <th>Status</th>
                <th>Action</th>
              </tr>
            </thead>

            <tbody>
              ${filtered.map(user => {
                  const active = user.status === "ACTIVE";
                  const protectedRole =
                      user.role === "SUPERVISORY_AUTHORITY";

                  return `
                    <tr>
                      <td>
                        <strong>${escapeHtml(user.name)}</strong>
                        
                      </td>

                      <td class="supervisor-wallet">
                        ${escapeHtml(user.walletAddress)}
                      </td>

                      <td>${escapeHtml(roleLabel(user.role))}</td>

                      <td>
                        ${escapeHtml(
                            user.regionName ||
                            user.regionId ||
                            (user.role === "CITIZEN" ? "Not assigned" : "-")
                        )}
                      </td>

                      <td>
                        <span class="user-status ${active ? "active" : "inactive"}">
                          ${escapeHtml(user.status)}
                        </span>
                      </td>

                      <td>
                        ${
                            protectedRole
                                ? '<span class="user-protected">Protected</span>'
                                : active
                                    ? `
                                      <button
                                        type="button"
                                        class="btn user-action-btn danger"
                                        data-user-action="deactivate"
                                        data-user-id="${escapeHtml(user.userId)}"
                                      >
                                        Deactivate
                                      </button>
                                    `
                                    : `
                                      <button
                                        type="button"
                                        class="btn user-action-btn success"
                                        data-user-action="reactivate"
                                        data-user-id="${escapeHtml(user.userId)}"
                                      >
                                        Reactivate
                                      </button>
                                    `
                        }
                      </td>
                    </tr>
                  `;
              }).join("")}
            </tbody>
          </table>
        </div>

        <p class="supervisor-user-count">
          Showing ${filtered.length} of ${supervisorUsers.length} account(s)
        </p>
    `;
}

async function submitSupervisorUser(event) {
    event.preventDefault();

    if (
        !identity ||
        identity.role !== "SUPERVISORY_AUTHORITY"
    ) {
        notify("Unauthorized operation.", "error");
        return;
    }

    const name = $("supervisorUserName").value.trim();
    const walletAddress = $("supervisorUserWallet").value.trim();
    const role = $("supervisorUserRole").value;
    const regionId = $("supervisorUserRegion").value;

    if (role === "LAND_ADMIN_OFFICER" && !regionId) {
        notify("Select an active administrative region.", "error");
        return;
    }

    const button = $("supervisorRegisterButton");
    button.disabled = true;
    button.textContent = "Registering...";

    try {
        await api("/users", {
            method: "POST",
            body: JSON.stringify({
                name,
                walletAddress,
                role,
                regionId: role === "LAND_ADMIN_OFFICER" ? regionId : null
            })
        });

        $("supervisorUserForm").reset();
        updateSupervisorRegionField();

        notify("User registered successfully.", "success");
        await loadUserManagement();

    } catch (error) {
        console.error("User registration failed:", error);
        notify(error.message, "error");

    } finally {
        button.disabled = false;
        button.textContent = "Register User";
    }
}

async function changeSupervisorUserStatus(userId, action) {
    const user = supervisorUsers.find(
        item => item.userId === userId
    );

    if (!user) {
        notify("Selected user was not found.", "error");
        return;
    }

    const deactivate = action === "deactivate";

    const confirmed = window.confirm(
        deactivate
            ? `Deactivate ${user.name}? Their blockchain role will be revoked.`
            : `Reactivate ${user.name}? Their original blockchain role will be restored.`
    );

    if (!confirmed) return;

    try {
        await api(
            `/users/${encodeURIComponent(userId)}/${action}`,
            { method: "PATCH" }
        );

        notify(
            deactivate
                ? "User deactivated successfully."
                : "User reactivated successfully.",
            "success"
        );

        await loadUserManagement();

    } catch (error) {
        console.error("User status update failed:", error);
        notify(error.message, "error");
    }
}

function initializeSupervisorUserManagement() {
    const form = $("supervisorUserForm");
    const role = $("supervisorUserRole");
    const search = $("supervisorUserSearch");
    const table = $("supervisorUserTableContainer");

    if (form && !form.dataset.bound) {
        form.dataset.bound = "true";
        form.addEventListener("submit", submitSupervisorUser);
    }

    if (role && !role.dataset.bound) {
        role.dataset.bound = "true";
        role.addEventListener("change", updateSupervisorRegionField);
    }

    if (search && !search.dataset.bound) {
        search.dataset.bound = "true";
        search.addEventListener("input", renderSupervisorUsers);
    }

    if (table && !table.dataset.bound) {
        table.dataset.bound = "true";

        table.addEventListener("click", event => {
            const button = event.target.closest("[data-user-action]");
            if (!button) return;

            changeSupervisorUserStatus(
                button.dataset.userId,
                button.dataset.userAction
            );
        });
    }

    updateSupervisorRegionField();
}

document.addEventListener(
    "DOMContentLoaded",
    initializeSupervisorUserManagement
);

// =========================================================
// END SUPERVISOR USER MANAGEMENT
// =========================================================


document.addEventListener("DOMContentLoaded", () => {
    $("registerAreaUnit")?.addEventListener("change", updateParcelDerivedFields);
    $("zoneAreaUnit")?.addEventListener("change", updateZoneGeometry);
    $("leaseCreateForm")?.addEventListener("submit", submitLeaseCreation);
    $("zoneCreateForm")?.addEventListener("submit", submitZoneCreation);
    $("resetZoneForm")?.addEventListener("click", () => setTimeout(resetGISZoneEditor, 0));
});

