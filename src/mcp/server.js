/**
 * MCP server core: tool listing and a call wrapper that turns every outcome into a protocol-level
 * result (text + structuredContent, or an isError result with an actionable message). Nothing here
 * throws to the transport, and errors never contain tokens or passwords.
 */

import { ZodError } from 'zod';
import { WeightWatchers } from '../node/client.js';
import { WWApiError } from '../core/errors.js';
import { WWAuthError } from '../core/errors.js';
import { TOOLS } from '../tools/index.js';
import { toJsonSchema } from '../tools/schema.js';

export const MAX_TEXT = 40000;

export function listTools(tools = TOOLS) {
  return tools.map((t) => ({
    name: t.name,
    description: t.description,
    inputSchema: toJsonSchema(t.schema),
    annotations: t.annotations,
  }));
}

/** User-facing message for any error; never a stack trace. */
export function describeError(err) {
  if (err instanceof ZodError) {
    const issues = err.issues.map((i) => `${i.path.join('.') || 'input'}: ${i.message}`);
    return `Invalid arguments - ${issues.join('; ')}`;
  }
  if (err instanceof WWApiError) {
    const hint =
      err.status === 401 || err.status === 403
        ? ' (not allowed - sign in again with ww_login)'
        : err.status === 404
          ? ' (not found - check the ID or path)'
          : err.status === 429
            ? ' (rate limited - wait a moment)'
            : '';
    return `${err.message}${hint}`;
  }
  if (err instanceof WWAuthError) return err.message;
  return String(err?.message ?? err);
}

function packResult(result) {
  const value = result === undefined ? { ok: true } : result;
  const structured = value !== null && typeof value === 'object' && !Array.isArray(value) ? value : { result: value };
  let text = JSON.stringify(value, null, 2);
  if (text.length > MAX_TEXT) {
    text = `${text.slice(0, MAX_TEXT)}\n... [truncated ${text.length - MAX_TEXT} characters; narrow the request with limit or filters to see the rest]`;
    return { content: [{ type: 'text', text }] };
  }
  return { content: [{ type: 'text', text }], structuredContent: structured };
}

/**
 * @param {string} name
 * @param {unknown} rawArgs
 * @param {{get: () => Promise<WeightWatchers>}} holder  client factory
 * @param {Array} [tools]
 */
export async function callTool(name, rawArgs, holder, tools = TOOLS) {
  const tool = tools.find((t) => t.name === name);
  if (!tool) return { isError: true, content: [{ type: 'text', text: `Unknown tool: ${name}` }] };
  try {
    const args = tool.schema.parse(rawArgs ?? {});
    const ww = tool.needsClient === false ? null : await holder.get();
    return packResult(await tool.handler(args, ww));
  } catch (err) {
    return { isError: true, content: [{ type: 'text', text: `Error: ${describeError(err)}` }] };
  }
}

/** One shared client, created on first use. */
export function clientHolder(options = {}) {
  let client = null;
  return {
    async get() {
      client ??= new WeightWatchers(options);
      return client;
    },
  };
}
