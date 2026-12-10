// Packs the one-click installation file for the Claude desktop app: build/app-inventor-2-mcp.mcpb
// Usage: npm run bundle
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { InMemoryTransport } from '@modelcontextprotocol/sdk/inMemory.js';
import { createServer } from '../dist/server.js';

const root = path.join(import.meta.dirname, '..');
const build = path.join(root, 'build');
const folder = path.join(build, 'bundle');
const target = path.join(build, 'app-inventor-2-mcp.mcpb');
const info = JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf8'));
const run = (command) => execFileSync(command, { cwd: folder, stdio: 'inherit', shell: true });

fs.rmSync(folder, { recursive: true, force: true });
fs.mkdirSync(folder, { recursive: true });
for (const f of ['dist', 'assets', 'LICENSE', 'NOTICE', 'package.json', 'package-lock.json']) fs.cpSync(path.join(root, f), path.join(folder, f), { recursive: true });
// Exactly the tested versions, without tools for development.
run('npm ci --omit=dev --ignore-scripts --no-audit --no-fund');

const client = new Client({ name: 'bundle', version: '1' });
const [a, b] = InMemoryTransport.createLinkedPair();
await Promise.all([createServer().connect(a), client.connect(b)]);
const tools = (await client.listTools()).tools.map((t) => ({ name: t.name, description: t.description.split(/(?<=\.)\s/)[0] }));
await client.close();

const manifest = {
  manifest_version: '0.3',
  name: 'app-inventor-2-mcp',
  display_name: 'App Inventor 2 MCP',
  version: info.version,
  description: 'Build, test and document MIT App Inventor 2 apps by talking to Claude. Not affiliated with MIT.',
  author: { name: 'PW-Chiu', url: 'https://github.com/PW-Chiu' },
  repository: { type: 'git', url: 'https://github.com/PW-Chiu/App-Inventor-2-AI2-MCP.git' },
  homepage: 'https://github.com/PW-Chiu/App-Inventor-2-AI2-MCP',
  support: info.bugs,
  license: info.license,
  icon: 'assets/icon.png',
  keywords: info.keywords,
  localization: { resources: 'assets/locales/${locale}.json', default_locale: 'en-US' },
  server: { type: 'node', entry_point: 'dist/index.js', mcp_config: { command: 'node', args: ['${__dirname}/dist/index.js'], env: {} } },
  tools,
  compatibility: { platforms: ['win32', 'darwin'], runtimes: { node: info.engines.node } },
};
fs.writeFileSync(path.join(folder, 'manifest.json'), JSON.stringify(manifest, null, 2));
fs.rmSync(target, { force: true });
run(`npx -y @anthropic-ai/mcpb@2.1.2 pack . "${target}"`);
