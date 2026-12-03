# Dynamic Identity / Authentication Patch

This patch removes the six-account bootstrap dependency and adds backend-verified wallet login plus supervisor-only user registration.

## Important deployment note

The Solidity source now initializes the deployer as the single supervisor and adds `revokeUser(address)`. The currently deployed Ganache contract is unchanged until redeployment. Do not run `node deployment/deploy.js` against the existing workspace until existing on-chain land/transfer/document state has been exported and a migration plan is ready. The backend can use the existing contract's `assignOfficer` and `assignCitizen` methods for new registrations while the current deployment remains active.

## Apply

1. Back up the complete project directory and `database/land_records.db`.
2. Overlay the files from this patch, preserving the existing `.env`, database and deployment artifact.
3. Run syntax checks:

```bash
node --check backend/services/session.service.js
node --check backend/middleware/actor.middleware.js
node --check backend/controllers/identity.controller.js
node --check backend/controllers/user.controller.js
node --check backend/routes/user.routes.js
node --check backend/server.js
node --check backend/services/blockchain.service.js
node --check frontend/app.js
node --check database/seed.js
node --check deployment/bootstrap-roles.js
```

4. With the current database in place, inspect the legacy account migration first:

```bash
node database/migrations/20261203-disable-legacy-seeded-users.js
```

5. If the displayed accounts are the old demo citizens/officers you intend to retire, apply it:

```bash
node database/migrations/20261203-disable-legacy-seeded-users.js --apply
```

This keeps rows to preserve historical land references; it does not delete user history.

6. Start the existing Ganache workspace, then check the supervisor mapping:

```bash
node deployment/bootstrap-roles.js
```

7. Start the backend:

```bash
npm start
```

## New API

- `POST /api/identity/challenge` with `{ "walletAddress": "0x..." }`
- `POST /api/identity/verify` with `{ "challengeId": "...", "signature": "0x..." }`
- `GET /api/users` — supervisor only
- `GET /api/users/citizens` — supervisor or officer
- `POST /api/users` — supervisor only, body example:

```json
{
  "name": "Example Citizen",
  "walletAddress": "0x1111111111111111111111111111111111111111",
  "role": "CITIZEN"
}
```

Officer example:

```json
{
  "name": "Example Officer",
  "walletAddress": "0x2222222222222222222222222222222222222222",
  "role": "LAND_ADMIN_OFFICER",
  "regionId": "REGION-01"
}
```

The `POST /api/users` request must include `Authorization: Bearer <session-token>` obtained from `/api/identity/verify`.

## Authentication behavior

- The backend issues a one-time challenge.
- MetaMask signs the exact backend-issued message.
- The backend recovers the signing address and checks the active SQLite user.
- The backend returns a 30-minute bearer token.
- The frontend keeps the token in memory and re-authenticates by signature after refresh.
- If `AUTH_TOKEN_SECRET` is not configured, a random secret is generated at backend startup; restarting the backend invalidates existing sessions. Set a stable random `AUTH_TOKEN_SECRET` in `.env` for predictable sessions across restarts.

## Current scope / limitations

- Dynamic registration is implemented at the API layer; a supervisor-facing registration form is not included in this first patch.
- Existing non-supervisor rows are preserved until the optional migration is applied.
- The current deployed contract still has its old bytecode and ABI. The Solidity source fix and `revokeUser` become active only after a controlled redeployment and state migration.
- The app's other request/transfer/document routes still need a route-by-route authorization pass. This patch does not claim every API route is secured yet.
