// Tests that need no database: pure logic and request-level guards.
process.env.JWT_SECRET = 'test-secret';
const request = require('supertest');
const createApp = require('../src/app');
const { decideIncidentAction, probe } = require('../src/services/checker');
const { isPrivateHost, validateMonitorUrl } = require('../src/utils/urlSafety');

describe('decideIncidentAction', () => {
  test.each([
    ['down', false, 'open'],
    ['down', true, 'none'], // already open: don't duplicate
    ['up', true, 'resolve'],
    ['up', false, 'none'],
  ])('result=%s, openIncident=%s -> %s', (resultStatus, hasOpenIncident, expected) => {
    expect(decideIncidentAction({ resultStatus, hasOpenIncident })).toBe(expected);
  });
});

describe('URL safety', () => {
  test.each(['localhost', '127.0.0.1', '10.1.2.3', '192.168.0.5', '172.20.0.1', '169.254.169.254', '[::1]', 'db.local'])(
    'blocks private host %s',
    (h) => expect(isPrivateHost(h)).toBe(true)
  );
  test.each(['example.com', '8.8.8.8', '172.32.0.1'])('allows public host %s', (h) =>
    expect(isPrivateHost(h)).toBe(false)
  );
  test('validateMonitorUrl rejects bad input and accepts https', () => {
    expect(validateMonitorUrl('not a url')).toMatch(/valid URL/);
    expect(validateMonitorUrl('ftp://example.com')).toMatch(/http/);
    expect(validateMonitorUrl('http://localhost:3000')).toMatch(/not allowed/);
    expect(validateMonitorUrl('https://example.com/health')).toBeNull();
  });
});

describe('probe', () => {
  test('up when status matches expected', async () => {
    const r = await probe({ url: 'https://x.test', expectedStatus: 200 }, { get: async () => ({ status: 200 }) });
    expect(r).toMatchObject({ status: 'up', statusCode: 200, error: null });
  });
  test('down when status differs', async () => {
    const r = await probe({ url: 'https://x.test', expectedStatus: 200 }, { get: async () => ({ status: 503 }) });
    expect(r).toMatchObject({ status: 'down', statusCode: 503 });
    expect(r.error).toMatch(/503/);
  });
  test('down (not thrown) on network error', async () => {
    const err = Object.assign(new Error('refused'), { code: 'ECONNREFUSED' });
    const r = await probe({ url: 'https://x.test' }, { get: async () => { throw err; } });
    expect(r).toMatchObject({ status: 'down', statusCode: null, error: 'ECONNREFUSED' });
  });
  test('timeout gives a readable message', async () => {
    const err = Object.assign(new Error('t'), { code: 'ECONNABORTED' });
    const r = await probe({ url: 'https://x.test' }, { get: async () => { throw err; } });
    expect(r.error).toBe('Request timed out');
  });
});

describe('HTTP guards (no DB needed)', () => {
  const app = createApp();
  test('health endpoint', async () => {
    const res = await request(app).get('/api/health');
    expect(res.status).toBe(200);
  });
  test('protected route without token -> 401', async () => {
    const res = await request(app).get('/api/monitors');
    expect(res.status).toBe(401);
    expect(res.body.error.message).toMatch(/Authentication/);
  });
  test('garbage token -> 401', async () => {
    const res = await request(app).get('/api/monitors').set('Authorization', 'Bearer nope');
    expect(res.status).toBe(401);
  });
  test('register validation errors list fields', async () => {
    const res = await request(app).post('/api/auth/register').send({ name: '', email: 'bad', password: 'short' });
    expect(res.status).toBe(400);
    expect(res.body.error.details.map((d) => d.field).sort()).toEqual(['email', 'name', 'password']);
  });
  test('malformed JSON -> 400', async () => {
    const res = await request(app).post('/api/auth/login').set('Content-Type', 'application/json').send('{bad');
    expect(res.status).toBe(400);
  });
  test('unknown route -> 404 JSON', async () => {
    const res = await request(app).get('/nope');
    expect(res.status).toBe(404);
    expect(res.body.error.message).toMatch(/not found/i);
  });
});
