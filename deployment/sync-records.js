require('dotenv').config();
const fs = require('fs');
const path = require('path');
const { ethers } = require('ethers');
const db = require('../database/database');

const artifactPath = path.join(__dirname, 'output', 'LandRegistry.json');
const rpcUrl = process.env.BLOCKCHAIN_RPC_URL || 'http://127.0.0.1:7546';
const expectedNetworkId = process.env.EXPECTED_NETWORK_ID;

async function main() {
  if (!fs.existsSync(artifactPath)) throw new Error('LandRegistry deployment artifact is missing.');
  const artifact = JSON.parse(fs.readFileSync(artifactPath, 'utf8'));
  if (!artifact.contractAddress || !artifact.abi) throw new Error('Deployment artifact is incomplete.');

  const provider = new ethers.JsonRpcProvider(rpcUrl);
  const network = await provider.getNetwork();
  const networkId = await provider.send('net_version', []);
  if (expectedNetworkId && String(networkId) !== String(expectedNetworkId)) {
    throw new Error(`Wrong network: expected ${expectedNetworkId}, connected ${networkId}.`);
  }
  if (artifact.chainId && String(artifact.chainId) !== network.chainId.toString()) {
    throw new Error(`Artifact chain ${artifact.chainId} does not match connected chain ${network.chainId}.`);
  }

  const supervisor = db.prepare(`SELECT user_id, wallet_address FROM users WHERE role='SUPERVISORY_AUTHORITY' AND status='ACTIVE'`).all();
  if (supervisor.length !== 1) throw new Error(`Expected one active supervisor, found ${supervisor.length}.`);
  if (supervisor[0].wallet_address.toLowerCase() !== String(artifact.deployerAddress).toLowerCase()) {
    throw new Error('The deployed contract owner does not match the active supervisor in SQLite.');
  }
  const signer = await provider.getSigner(supervisor[0].wallet_address);
  const contract = new ethers.Contract(artifact.contractAddress, artifact.abi, signer);
  const roleResult = await contract.getRole(supervisor[0].wallet_address);
  if (Number(roleResult[0]) !== 1) throw new Error('Deployer is not supervisor on the new contract.');

  const users = db.prepare(`SELECT user_id, wallet_address, role, region_id, status FROM users WHERE status='ACTIVE' AND role IN ('LAND_ADMIN_OFFICER','CITIZEN') ORDER BY role, user_id`).all();
  for (const user of users) {
    const current = await contract.getRole(user.wallet_address);
    const role = Number(current[0]);
    if (user.role === 'LAND_ADMIN_OFFICER') {
      if (role === 2 && current[1] === user.region_id) continue;
      if (role !== 0) throw new Error(`Wallet role conflict for ${user.user_id}; refusing to overwrite.`);
      const tx = await contract.assignOfficer(user.wallet_address, user.region_id);
      await tx.wait();
    } else {
      if (role === 3) continue;
      if (role !== 0) throw new Error(`Wallet role conflict for ${user.user_id}; refusing to overwrite.`);
      const tx = await contract.assignCitizen(user.wallet_address);
      await tx.wait();
    }
    console.log(`Role synchronized: ${user.user_id} (${user.role})`);
  }

  const officers = db.prepare(`SELECT user_id, wallet_address, region_id FROM users WHERE role='LAND_ADMIN_OFFICER' AND status='ACTIVE'`).all();
  const officerByRegion = new Map(officers.map(x => [x.region_id, x]));
  const lands = db.prepare(`SELECT land_id, survey_number, parcel_area, area_unit, location, land_use_type, zone, region_id, status, current_owner_id FROM lands ORDER BY land_id`).all();

  // Validate the entire migration input before sending the first land transaction.
  for (const land of lands) {
    if (!officerByRegion.has(land.region_id)) throw new Error(`No active officer for region ${land.region_id} (${land.land_id}).`);
    if (!Number.isSafeInteger(Number(land.parcel_area)) || Number(land.parcel_area) <= 0) throw new Error(`Invalid whole-number parcel area for ${land.land_id}: ${land.parcel_area}`);
    if (land.current_owner_id) {
      const owner = db.prepare(`SELECT wallet_address, status, role FROM users WHERE user_id=?`).get(land.current_owner_id);
      if (!owner) throw new Error(`Missing owner ${land.current_owner_id} for ${land.land_id}.`);
      if (owner.role !== 'CITIZEN') throw new Error(`Owner ${land.current_owner_id} is not a citizen.`);
    }
  }

  for (const land of lands) {
    let exists = true;
    try { await contract.getLand(land.land_id); }
    catch (error) {
      const message = `${error.shortMessage || ''} ${error.reason || ''} ${error.message || ''}`.toLowerCase();
      if (message.includes('land missing') || message.includes('execution reverted')) exists = false;
      else throw error;
    }
    if (exists) {
      const chainLand = await contract.getLand(land.land_id);
      const expectedOwner = land.current_owner_id
        ? db.prepare(`SELECT wallet_address FROM users WHERE user_id=?`).get(land.current_owner_id).wallet_address
        : ethers.ZeroAddress;
      if (chainLand.currentOwner.toLowerCase() !== expectedOwner.toLowerCase()) {
        throw new Error(`Existing chain land ${land.land_id} has a different owner; refusing to overwrite.`);
      }
      console.log(`Land already synchronized: ${land.land_id}`);
      continue;
    }

    const officer = officerByRegion.get(land.region_id);
    const officerSigner = await provider.getSigner(officer.wallet_address);
    const officerContract = contract.connect(officerSigner);
    let tx = await officerContract.registerLand(
      land.land_id, land.survey_number, Number(land.parcel_area),
      land.area_unit, land.location, land.land_use_type,
      land.zone || '', land.region_id
    );
    await tx.wait();

    if (land.current_owner_id) {
      const owner = db.prepare(`SELECT wallet_address FROM users WHERE user_id=?`).get(land.current_owner_id);
      tx = await officerContract.allocateLand(land.land_id, owner.wallet_address);
      await tx.wait();
    }
    console.log(`Land synchronized: ${land.land_id}`);
  }

  const documents = db.prepare(`SELECT d.document_id, d.land_id, d.transaction_id,
      d.document_type, d.sha256_hash, d.ipfs_cid, l.region_id
      FROM documents d JOIN lands l ON l.land_id = d.land_id
      WHERE d.sha256_hash IS NOT NULL AND length(d.sha256_hash) = 64
        AND d.ipfs_cid IS NOT NULL AND length(d.ipfs_cid) > 0
      ORDER BY d.document_id`).all();
  let anchoredDocuments = 0;
  for (const doc of documents) {
    const officer = officerByRegion.get(doc.region_id);
    if (!officer) throw new Error(`No active officer for document ${doc.document_id}.`);
    let exists = true;
    try { await contract.getDocument(doc.document_id); }
    catch (error) {
      const message = `${error.shortMessage || ''} ${error.reason || ''} ${error.message || ''}`.toLowerCase();
      if (message.includes('document does not exist') || message.includes('execution reverted')) exists = false;
      else throw error;
    }
    if (exists) continue;
    const officerSigner = await provider.getSigner(officer.wallet_address);
    const officerContract = contract.connect(officerSigner);
    const tx = await officerContract.anchorDocument(
      doc.document_id,
      doc.land_id,
      doc.transaction_id || `MIGRATION-${doc.document_id}`,
      doc.document_type,
      doc.sha256_hash,
      doc.ipfs_cid
    );
    await tx.wait();
    anchoredDocuments += 1;
    console.log(`Document hash anchored: ${doc.document_id}`);
  }

  console.log(`Synchronization completed. Users: ${users.length}; lands: ${lands.length}; document anchors added: ${anchoredDocuments}.`);
  console.log('SQLite records were read for synchronization. The old contract was not modified.');
}

main().catch(error => { console.error('RECORD SYNCHRONIZATION FAILED:', error.message); process.exitCode = 1; })
  .finally(() => db.close());
