/** End to end over stdio with the real SDK client: no WW login, no network. */

import test from 'node:test';
import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StdioClientTransport } from '@modelcontextprotocol/sdk/client/stdio.js';
import { TOOLS } from '../src/tools/index.js';
import { tmpHome } from './helpers.js';

test('the stdio server lists all tools with annotations and answers ww_status', async () => {
  const transport = new StdioClientTransport({
    command: process.execPath,
    args: [fileURLToPath(new URL('../src/index.js', import.meta.url))],
    env: { ...process.env, WW_HOME: tmpHome(), WW_EMAIL: '', WW_PASSWORD: '' },
    stderr: 'pipe',
  });
  const client = new Client({ name: 'test', version: '0.0.0' });
  await client.connect(transport);
  try {
    const { tools } = await client.listTools();
    assert.equal(tools.length, TOOLS.length);
    const untrack = tools.find((t) => t.name === 'ww_untrack');
    assert.equal(untrack.annotations.destructiveHint, true);
    assert.equal(tools.find((t) => t.name === 'ww_day').annotations.readOnlyHint, true);

    const status = await client.callTool({ name: 'ww_status', arguments: {} });
    assert.equal(status.isError, undefined);
    assert.equal(status.structuredContent.loggedIn, false);

    const day = await client.callTool({ name: 'ww_day', arguments: {} });
    assert.equal(day.isError, true);
    assert.match(day.content[0].text, /Not signed in/);
  } finally {
    await client.close();
  }
});
