# Blockchain-Based Land Record Management System

**A Blockchain-Assisted Land Registry Management Prototype**

A web-based academic project exploring how blockchain technology, geospatial information systems (GIS), and conventional database management can work together to improve the organization, verification, and management of land records.

---

## 1. Project Overview

The Blockchain-Based Land Record Management System is an academic prototype designed to demonstrate a structured and transparent approach to digital land record management.

Traditional land record management can involve fragmented records, manual verification, document inconsistencies, and limited visibility into transaction history. This project explores a layered approach in which a conventional database manages application data, blockchain supports transaction integrity, document hashes help verify file integrity, and GIS provides geographical context for land parcels and administrative zones.

The system provides role-based interfaces for citizens, land administration officers, and supervisory authorities.

**Project scope:** This is a prototype developed for academic demonstration and experimentation. It is not a production government land registry and does not connect to official government land-record databases.

## 2. Key Features

- Role-based access for citizens, land administration officers, and supervisory authorities.
- Wallet-based authentication using MetaMask.
- Land record registration and management.
- Government land allocation and land modification workflows.
- Land transfer and request management.
- Blockchain-assisted transaction recording.
- Document management with SHA-256 integrity verification.
- IPFS-based document storage integration.
- GIS-based district, zone, and parcel visualization.
- District-specific operational access for land administration officers.
- Supervisor-configurable zone and parcel area limits.
- Audit history and administrative monitoring.

## 3. User Roles

### Public

- Access the public-facing land search interface.
- Explore available public land information.

### Citizen

- Access personal land records.
- View registered documents.
- Submit supported land-related requests.
- Monitor request and transaction history.

### Land Administration Officer

- Operate within the assigned administrative district.
- Register and manage authorized land parcels.
- Review citizen requests.
- Manage regional land administration operations.
- View relevant regional audit information.

### Supervisory Authority

- Access the system-wide administrative dashboard.
- Monitor land records and transactions.
- Manage administrative users and regional assignments.
- Configure land-use zones and area policies.
- Review system activity and administrative operations.
- View the Krishna and NTR district GIS maps.

## 4. Technology Stack

| Technology                     | Purpose                                       |
| ------------------------------ | --------------------------------------------- |
| HTML5                          | Application structure and user interface      |
| CSS3                           | Styling and responsive interface              |
| JavaScript                     | Frontend functionality and API interaction    |
| Node.js                        | Backend runtime environment                   |
| Express.js                     | Backend API and HTTP routing                  |
| SQLite                         | Relational application database               |
| Solidity                       | Smart contract development                    |
| Ethereum-compatible blockchain | Blockchain transaction environment            |
| Ganache                        | Local blockchain development and testing      |
| MetaMask                       | Wallet connection and transaction signing     |
| ethers.js                      | Blockchain and smart contract interaction     |
| IPFS                           | Distributed document storage integration      |
| SHA-256                        | Document integrity verification               |
| Leaflet.js                     | Interactive GIS maps                          |
| Leaflet.draw                   | Drawing and editing geographical features     |
| GeoJSON                        | Geographical data representation              |
| OpenStreetMap                  | Geographical reference data                   |
| Turf.js                        | Geospatial operations and geometry validation |

## 5. System Architecture

The application follows a layered architecture.

### Presentation Layer

Provides the web interface for public users, citizens, officers, and supervisors.

### Application Layer

Handles authentication, role management, land registration, allocation, transfers, modifications, and administrative workflows.

### Backend Layer

Provides API endpoints, business logic, validation, and communication between the frontend, database, blockchain, and document services.

### Database Layer

SQLite stores structured application information, including users, regions, zones, land records, requests, and audit information.

### Blockchain Layer

Solidity smart contracts provide blockchain-assisted operations for relevant land registry activities.

### Document Integrity Layer

SHA-256 hashes are used to verify document integrity and detect changes to stored files.

### Document Storage Layer

IPFS integration provides a content-addressed storage mechanism for supported documents.

### GIS Layer

Provides district-level geographical references, zone visualization, parcel mapping, and spatial validation.

## 6. GIS and Geographical Management

The GIS module provides geographical visualization and spatial management for two administrative districts in Andhra Pradesh:

- Krishna District — REGION-01
- NTR District — REGION-02

The system distinguishes between district boundaries, administrative zones, and registered land parcels.

**GIS capabilities include:**

- District-level map visualization.
- Supervisor access to both district maps.
- District-specific officer map access.
- Land-use zone visualization.
- Parcel drawing and registration.
- Zone and parcel geometry validation.
- Parcel overlap and zone-containment checks.
- Configurable minimum and maximum parcel area limits.
- Geographical reference data stored in GeoJSON format.

The GIS implementation uses separate data locations for different purposes:

- `data/gis/` — backend GIS reference sources and supporting data.
- `frontend/data/gis/` — geographical data consumed by the frontend map.

**Geographical data disclaimer:** District outlines and other reference layers are intended for prototype visualization and spatial planning. They are not government-certified cadastral boundaries or legal proof of ownership. OpenStreetMap data attribution and applicable ODbL licensing requirements must be respected.

## 7. Blockchain and Document Integrity

The blockchain component uses Solidity smart contracts in an Ethereum-compatible environment.

Ganache is used as the local blockchain development environment, while MetaMask provides wallet connectivity and transaction signing.

The document integrity workflow uses SHA-256 to generate document hashes. These hashes can be used to verify whether a document has changed after registration.

IPFS integration provides content-addressed document storage.

The project uses a hybrid architecture rather than attempting to store the entire application database directly on the blockchain.

## 8. Database Management

SQLite is used for structured application data.

The database supports information related to:

- User identities and roles.
- Administrative regions.
- Land-use zones.
- Land records and parcel information.
- Allocation and transfer workflows.
- Land modification requests.
- Lease-related information.
- Audit history.

The database remains the primary application data store, while blockchain functionality is used for supported integrity and transaction-related operations.

## 9. Project Structure

```text
Blockchain-Land-Record-V2/
│
├── backend/
│   ├── config/
│   ├── controllers/
│   ├── middleware/
│   ├── routes/
│   ├── services/
│   └── server.js
│
├── contracts/
│   └── Solidity smart contracts
│
├── database/
│   ├── Database configuration
│   ├── Migrations
│   └── Seed scripts
│
├── deployment/
│   └── Blockchain deployment utilities
│
├── frontend/
│   ├── app.js
│   ├── index.html
│   ├── style.css
│   └── data/
│       └── gis/
│
├── data/
│   └── gis/
│       ├── raw/
│       ├── Source discovery data
│       └── GIS reference files
│
├── documents/
├── ipfs/
├── scripts/
│
├── package.json
├── package-lock.json
├── .env.example
├── .gitignore
└── README.md
```

_This structure is a simplified overview. Some generated, local-only, and configuration files are intentionally excluded._

## 10. Installation and Setup

### Prerequisites

- Node.js and npm.
- Git.
- Ganache.
- MetaMask browser extension.
- IPFS service, if document storage functionality is being used.

### Step 1: Clone the repository

```bash
git clone <repository-url>
cd Blockchain-Land-Record-V2
```

### Step 2: Install dependencies

```bash
npm install
```

### Step 3: Configure environment variables

Create a local `.env` file using the project's environment configuration template.

Configure the required database, blockchain, authentication, and IPFS settings according to the existing project configuration.

Do not commit `.env` or private credentials to version control.

### Step 4: Start the local blockchain

Start the configured Ganache workspace and ensure that the existing deployment configuration is available.

**Important:** Do not redeploy or replace an existing contract deployment without first reviewing the existing blockchain state and preparing an appropriate migration plan.

### Step 5: Start the backend

```bash
npm start
```

Open the frontend through the configured backend or an HTTP development server.

For blockchain-dependent functionality, ensure that MetaMask is connected to the correct local network.

## 11. Testing and Verification

The repository includes scripts for selected system and GIS checks.

Examples include:

```bash
node system-test.js
node scripts/verify-gis-data.js
```

Additional scripts are available under the `scripts/` directory for GIS data discovery, preparation, validation, and related development operations.

Testing coverage depends on the configured backend, database, blockchain, and available geographical reference data. Consult the relevant installation instructions before running optional import or migration workflows.

## 12. Current Limitations

- This is an academic prototype, not a production-ready government registry.
- The system does not integrate with official government land-record databases.
- GIS reference geometry is not legally authoritative cadastral data.
- Blockchain deployment and migration require careful handling of existing contract state.
- Some geographical reference layers depend on external data providers and availability.
- The prototype does not claim complete production-level security or legal validation of land ownership.
- Local blockchain and IPFS services must be configured for their respective features.

## 13. Future Scope

Potential future improvements include:

- Integration with verified government geographical and land-record datasets.
- More comprehensive role-based authorization and security testing.
- Improved blockchain transaction verification and migration workflows.
- Expanded GIS validation and administrative boundary support.
- Enhanced document verification and audit reporting.
- Deployment in a controlled production-like environment.

## 14. Author's Note

This project represents an important learning experience in understanding how different technologies can work together to address a real-world administrative problem.

Throughout its development, I explored backend development, database management, blockchain integration, smart contracts, document integrity, and geographical information systems.

The project evolved through multiple iterations, with improvements to its architecture, validation workflows, and geographical capabilities. Not every component represents a production-level implementation, but each stage provided an opportunity to understand the engineering decisions involved in building a complex application.

My objective was not simply to combine multiple technologies, but to understand the purpose of each component and how they contribute to a larger system.

**Built as an academic project with the goal of learning, experimenting, and continuously improving.**

---

_Blockchain-Based Land Record Management System — Academic Prototype._
**Developed by:** Abdul Rafiath Shaik  
**Project:** Blockchain-Based Land Record Management System  
**Batch:** B.Tech AI & DS (2023–2027)
