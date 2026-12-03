require('dotenv').config();
const fs = require('fs');
const path = require('path');
const solc = require('solc');

const root = path.join(__dirname, '..');
const sourcePath = path.join(root, 'contracts', 'LandRegistry.sol');
const outputPath = path.join(__dirname, 'output', 'LandRegistry.compiled.json');

function main() {
  if (!fs.existsSync(sourcePath)) throw new Error(`Missing Solidity source: ${sourcePath}`);
  const source = fs.readFileSync(sourcePath, 'utf8');
  const input = {
    language: 'Solidity',
    sources: { 'LandRegistry.sol': { content: source } },
    settings: {
      viaIR: true,
      optimizer: { enabled: true, runs: 1 },
      evmVersion: 'paris',
      outputSelection: { '*': { '*': ['abi', 'evm.bytecode', 'evm.deployedBytecode'] } }
    }
  };
  const output = JSON.parse(solc.compile(JSON.stringify(input)));
  const errors = (output.errors || []).filter(x => x.severity === 'error');
  for (const item of (output.errors || [])) {
    const stream = item.severity === 'error' ? console.error : console.warn;
    stream(item.formattedMessage);
  }
  if (errors.length) process.exit(1);
  const contract = output.contracts?.['LandRegistry.sol']?.LandRegistry;
  if (!contract?.evm?.bytecode?.object || !contract?.evm?.deployedBytecode?.object) {
    throw new Error('Compiler returned incomplete contract bytecode.');
  }
  const artifact = {
    contractName: 'LandRegistry',
    sourceName: 'LandRegistry.sol',
    compilerVersion: solc.version(),
    abi: contract.abi,
    bytecode: `0x${contract.evm.bytecode.object}`,
    deployedBytecode: `0x${contract.evm.deployedBytecode.object}`,
    compiledAt: new Date().toISOString()
  };
  fs.mkdirSync(path.dirname(outputPath), { recursive: true });
  fs.writeFileSync(outputPath, JSON.stringify(artifact, null, 2));
  console.log(`Compilation successful. ABI entries: ${artifact.abi.length}`);
  console.log(`Artifact: ${outputPath}`);
}

try { main(); } catch (error) { console.error(error.message); process.exit(1); }
