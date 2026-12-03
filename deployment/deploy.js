// Safe entry point retained for compatibility with older run instructions.
// It delegates to the current deployment flow and never writes the legacy artifact.
require('./deploy-contract');
