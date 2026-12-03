#!/usr/bin/env node
/**
 * MCP server for WeightWatchers (stdio): daily points, food diary, food search and points
 * calculation as tools, plus raw API access. stdout carries the protocol; all logging goes to stderr.
 */

import { Server } from '@modelcontextprotocol/sdk/server/index.js';
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js';
import { CallToolRequestSchema, ListToolsRequestSchema } from '@modelcontextprotocol/sdk/types.js';
import { listTools, callTool, clientHolder } from './server.js';
import { VERSION } from '../core/version.js';

const log = (msg) => process.stderr.write(`ww: ${msg}\n`);

// A stray rejection or exception must never take the stdio server down.
process.on('unhandledRejection', (err) => log(`unhandled rejection: ${err?.message ?? err}`));
process.on('uncaughtException', (err) => log(`uncaught exception: ${err?.message ?? err}`));

const holder = clientHolder();

const server = new Server({ name: 'unofficial-weightwatchers-mcp', version: VERSION }, { capabilities: { tools: {} } });
server.setRequestHandler(ListToolsRequestSchema, async () => ({ tools: listTools() }));
server.setRequestHandler(CallToolRequestSchema, async (request) => callTool(request.params.name, request.params.arguments, holder));

await server.connect(new StdioServerTransport());
log('MCP server running (stdio).');
