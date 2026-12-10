#!/usr/bin/env node
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js';
import { createServer } from './server.js';

// stdout carries the protocol, so diagnostics must go to stderr.
try {
  await createServer().connect(new StdioServerTransport());
} catch (e) {
  console.error(e);
  process.exit(1);
}
