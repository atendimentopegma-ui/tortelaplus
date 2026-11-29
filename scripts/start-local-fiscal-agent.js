// Local test launcher. Never loads or changes production settings.
const fs = require('fs');
const path = require('path');
const root = path.join(__dirname, '..');
const env = JSON.parse(fs.readFileSync(path.join(root, 'data-local', 'ambiente-local.json'), 'utf8'));
for (const key of ['TORTELAPLUS_AGENT_TOKEN', 'TORTELAPLUS_AGENT_DATA']) if (env[key]) process.env[key] = String(env[key]);
process.env.TORTELAPLUS_AGENT_HOST = '127.0.0.1';
process.env.TORTELAPLUS_AGENT_PORT = '4186';
process.env.TORTELAPLUS_AGENT_ENGINE = 'components';
process.env.TORTELAPLUS_AGENT_RUNTIME = path.join(root, 'runtime', 'fiscal');
process.env.TORTELAPLUS_AGENT_DATA = path.join(root, 'data-local', 'fiscal-agent');
require('../fiscal-agent');
