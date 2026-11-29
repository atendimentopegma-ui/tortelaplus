const fs = require('fs'), path = require('path');
const root = path.join(__dirname, '..');
const env = JSON.parse(fs.readFileSync(path.join(root, 'data-local/ambiente-local.json'), 'utf8'));
for (const [key,value] of Object.entries(env)) if (!key.startsWith('LOCAL_TEST_')) process.env[key] = String(value);
process.env.PORT = '4176';
process.env.TORTELAPLUS_LOCAL_FISCAL_TEST = 'true';
process.env.TORTELAPLUS_LOCAL_PDF_PYTHON = path.join(process.env.USERPROFILE,'.cache/codex-runtimes/codex-primary-runtime/dependencies/python/python.exe');
require('../server');
