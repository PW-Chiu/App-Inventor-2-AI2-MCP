#!/usr/bin/env node
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js';
import { VERSION, createServer } from './server.js';
import { Updater } from './update.js';

// stdout carries the protocol, so diagnostics must go to stderr.
try {
  const updater = new Updater(VERSION);
  await createServer(undefined, undefined, undefined, undefined, updater).connect(new StdioServerTransport());
  // In the background, so that starting is not slower. Errors end up in check_setup.
  void updater.check();
} catch (e) {
  console.error(e);
  process.exit(1);
}
