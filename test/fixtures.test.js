/** The committed samples must contain only invented data. */

import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';

const dir = new URL('./fixtures/', import.meta.url);
const files = fs.readdirSync(dir).filter((f) => f.endsWith('.json'));

test('fixtures exist and parse', () => {
  assert.ok(files.length >= 30);
  for (const f of files) JSON.parse(fs.readFileSync(new URL(f, dir), 'utf8'));
});

test('fixtures carry no e-mail, token, real-looking member or object IDs, or foreign URLs', () => {
  for (const f of files) {
    const text = fs.readFileSync(new URL(f, dir), 'utf8');
    assert.ok(!text.includes('@'), `${f}: contains "@"`);
    assert.ok(!/eyJ[A-Za-z0-9_-]{10,}/.test(text), `${f}: looks like a JWT`);
    assert.ok(!/bearer|password|tokenId/i.test(text), `${f}: credential word`);
    for (const id of text.match(/\b[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\b/g) ?? []) {
      assert.match(id, /^00000000-0000-4000-8000-/, `${f}: UUID ${id} is not an invented one`);
    }
    for (const id of text.match(/(?<![0-9a-zA-Z])[0-9a-f]{24}(?![0-9a-zA-Z])/g) ?? []) {
      assert.match(id, /^c0ffee/, `${f}: object ID ${id} is not an invented one`);
    }
    for (const url of text.match(/https?:\/\/[^"\s]+/g) ?? []) assert.match(url, /^https:\/\/example\.test\//, `${f}: ${url}`);
  }
});
