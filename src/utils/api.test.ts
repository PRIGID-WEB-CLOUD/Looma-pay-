import test from 'node:test';
import assert from 'node:assert/strict';
import { readApiJson } from './api';

test('readApiJson parses valid JSON responses', async () => {
  const res = new Response(JSON.stringify({ deleted: true, id: 'chk_123' }), {
    status: 200,
    headers: { 'Content-Type': 'application/json' },
  });
  const data = await readApiJson<{ deleted: boolean; id: string }>(res);
  assert.equal(data.deleted, true);
  assert.equal(data.id, 'chk_123');
});

test('readApiJson turns HTML error pages into readable error messages instead of JSON syntax errors', async () => {
  const res = new Response('<html><head><title>502 Bad Gateway</title></head><body>Bad Gateway</body></html>', {
    status: 502,
    headers: { 'Content-Type': 'text/html; charset=utf-8' },
  });
  await assert.rejects(
    () => readApiJson(res),
    (err: Error) =>
      err.message.includes('HTML error page instead of JSON') &&
      err.message.includes('HTTP 502') &&
      !err.message.includes('Unexpected token')
  );
});

test('readApiJson rejects empty error responses with HTTP status context', async () => {
  const res = new Response('', {
    status: 404,
    statusText: 'Not Found',
  });
  await assert.rejects(() => readApiJson(res), /HTTP 404/);
});
