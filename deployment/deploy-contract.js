require('dotenv').config();
const fs = require('fs');
const path = require('path');
const readline = require('readline/promises');
const { ethers } = require('ethers');

const rpcUrl = process.env.BLOCKCHAIN_RPC_URL || 'http://127.0.0.1:7546';
const expectedNetworkId = process.env.EXPECTED_NETWORK_ID;
const artifactPath = path.join(__dirname, 'output', 'LandRegistry.compiled.json');
const outputPath = path.join(__dirname, 'output', 'LandRegistry.json');

async function main() {
  if (!fs.existsSync(artifactPath)) throw new Error('Compile first: npm run contract:compile');
  const artifact = JSON.parse(fs.readFileSync(artifactPath, 'utf8'));
  if (!artifact.abi || !artifact.bytecode || !artifact.bytecode.startsWith('0x')) {
    throw new Error('Compiled artifact is incomplete.');
  }
  const provider = new ethers.JsonRpcProvider(rpcUrl);
  const network = await provider.getNetwork();
  const networkId = await provider.send('net_version', []);
  if (expectedNetworkId && String(networkId) !== String(expectedNetworkId)) {
    throw new Error(`Network mismatch: expected ${expectedNetworkId}, connected ${networkId}.`);
  }
  const accounts = await provider.send('eth_accounts', []);
  if (!accounts.length) throw new Error('No unlocked Ganache account available.');
  let expectedSupervisor = process.env.INITIAL_SUPERVISOR_WALLET || null;
  if (!expectedSupervisor) {
    const previousArtifact = path.join(__dirname, 'output', 'LandRegistryV2.json');
    if (fs.existsSync(previousArtifact)) {
      try { expectedSupervisor = JSON.parse(fs.readFileSync(previousArtifact, 'utf8')).deployerAddress || null; }
      catch { throw new Error('Unable to read the previous deployment metadata to verify the supervisor wallet.'); }
    }
  }
  if (!expectedSupervisor) throw new Error('Set INITIAL_SUPERVISOR_WALLET to the existing supervisor wallet before deploying.');
  if (accounts[0].toLowerCase() !== expectedSupervisor.toLowerCase()) {
    throw new Error(`Ganache account #0 (${accounts[0]}) is not the registered supervisor (${expectedSupervisor}). Deployment cancelled.`);
  }
  const deployer = await provider.getSigner(accounts[0]);
  const rl = readline.createInterface({ input: process.stdin, output: process.stdout });
  const answer = await rl.question(`About to deploy a NEW LandRegistry contract to RPC ${rpcUrl} (chain ${network.chainId}, network ${networkId}) using ${accounts[0]}. This does NOT migrate existing on-chain state. Type DEPLOY_NEW_CONTRACT to continue: `);
  rl.close();
  if (answer !== 'DEPLOY_NEW_CONTRACT') throw new Error('Deployment cancelled.');

  const factory = new ethers.ContractFactory(artifact.abi, artifact.bytecode, deployer);
  const contract = await factory.deploy();
  await contract.waitForDeployment();
  const address = await contract.getAddress();
  const receipt = await contract.deploymentTransaction().wait();
  const deployed = {
    ...artifact,
    contractAddress: address,
    chainId: network.chainId.toString(),
    networkId: String(networkId),
    deployerAddress: accounts[0],
    deploymentTxHash: receipt.hash,
    deploymentBlock: receipt.blockNumber,
    deployedAt: new Date().toISOString()
  };
  fs.writeFileSync(outputPath, JSON.stringify(deployed, null, 2));
  console.log(`LandRegistry deployed at ${address}`);
  console.log(`Deployment artifact: ${outputPath}`);
  console.log('Previous deployment artifact was not changed. Existing on-chain records were not migrated.');
}

main().catch(error => { console.error(error); process.exit(1); });
