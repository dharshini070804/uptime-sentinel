// Integration tests against an in-memory MongoDB (mongodb-memory-server downloads a
// MongoDB binary on first run, so this needs internet access the first time).
process.env.JWT_SECRET = 'test-secret';

// Replace the real HTTP client used by runCheck with a controllable mockFake,
// so tests can simulate a site going down and coming back up.
const mockFake = { mode: { status: 200, throwCode: null } };
const mockFakeClient = {
  get: async () => {
    if (mockFake.mode.throwCode) throw Object.assign(new Error('network'), { code: mockFake.mode.throwCode });
    return { status: mockFake.mode.status };
  },
};
jest.mock('../src/services/checker', () => {
  const actual = jest.requireActual('../src/services/checker');
  return {
    ...actual,
    runCheck: (monitor, client) => actual.runCheck(monitor, client || mockFakeClient),
    tick: (client) => actual.tick(client || mockFakeClient),
  };
});

const mongoose = require('mongoose');
const request = require('supertest');
const { MongoMemoryServer } = require('mongodb-memory-server');
const createApp = require('../src/app');
const Monitor = require('../src/models/Monitor');
const Check = require('../src/models/Check');
const Incident = require('../src/models/Incident');
const checker = require('../src/services/checker');

let mongod;
let app;

beforeAll(async () => {
  mongod = await MongoMemoryServer.create();
  await mongoose.connect(mongod.getUri());
  app = createApp();
});
afterAll(async () => {
  await mongoose.disconnect();
  await mongod.stop();
});
beforeEach(async () => {
  mockFake.mode = { status: 200, throwCode: null };
  await Promise.all(Object.values(mongoose.connection.collections).map((c) => c.deleteMany({})));
});

async function signUp(email = 'a@test.com') {
  const res = await request(app).post('/api/auth/register').send({ name: 'Tester', email, password: 'password123' });
  return { token: res.body.token, user: res.body.user, res };
}
const authed = (token) => ({ Authorization: `Bearer ${token}` });

describe('auth', () => {
  test('register returns token and never leaks the password', async () => {
    const { res } = await signUp();
    expect(res.status).toBe(201);
    expect(res.body.token).toBeTruthy();
    expect(JSON.stringify(res.body)).not.toMatch(/password/);
  });
  test('duplicate email -> 409', async () => {
    await signUp();
    const { res } = await signUp();
    expect(res.status).toBe(409);
  });
  test('login success and wrong password', async () => {
    await signUp();
    const ok = await request(app).post('/api/auth/login').send({ email: 'a@test.com', password: 'password123' });
    expect(ok.status).toBe(200);
    const bad = await request(app).post('/api/auth/login').send({ email: 'a@test.com', password: 'wrongpass1' });
    expect(bad.status).toBe(401);
  });
  test('/auth/me returns the current user', async () => {
    const { token } = await signUp();
    const res = await request(app).get('/api/auth/me').set(authed(token));
    expect(res.body.user.email).toBe('a@test.com');
  });
});

describe('monitor CRUD', () => {
  test('rejects private URLs and too-small intervals', async () => {
    const { token } = await signUp();
    const res = await request(app)
      .post('/api/monitors').set(authed(token))
      .send({ name: 'Local', url: 'http://localhost:3000', intervalSeconds: 5 });
    expect(res.status).toBe(400);
    const fields = res.body.error.details.map((d) => d.field);
    expect(fields).toEqual(expect.arrayContaining(['url', 'intervalSeconds']));
  });

  test('create -> list -> update -> delete (with cascade)', async () => {
    const { token } = await signUp();
    const created = await request(app)
      .post('/api/monitors').set(authed(token))
      .send({ name: 'Site', url: 'https://example.com' });
    expect(created.status).toBe(201);
    expect(created.body.monitor.intervalSeconds).toBe(60); // default applied
    const id = created.body.monitor._id;

    const list = await request(app).get('/api/monitors').set(authed(token));
    expect(list.body.monitors).toHaveLength(1);

    const upd = await request(app).put(`/api/monitors/${id}`).set(authed(token)).send({ name: 'Renamed', active: false });
    expect(upd.body.monitor).toMatchObject({ name: 'Renamed', active: false });

    const emptyUpd = await request(app).put(`/api/monitors/${id}`).set(authed(token)).send({});
    expect(emptyUpd.status).toBe(400);

    await Check.create({ monitor: id, status: 'up' });
    await Incident.create({ monitor: id, user: created.body.monitor.user });
    const del = await request(app).delete(`/api/monitors/${id}`).set(authed(token));
    expect(del.status).toBe(204);
    expect(await Check.countDocuments({ monitor: id })).toBe(0);
    expect(await Incident.countDocuments({ monitor: id })).toBe(0);
  });

  test("a user cannot see or modify another user's monitor", async () => {
    const a = await signUp('a@test.com');
    const b = await signUp('b@test.com');
    const m = await Monitor.create({ user: a.user.id, name: 'A site', url: 'https://example.com' });
    expect((await request(app).get(`/api/monitors/${m._id}`).set(authed(b.token))).status).toBe(404);
    expect((await request(app).delete(`/api/monitors/${m._id}`).set(authed(b.token))).status).toBe(404);
    expect((await request(app).get('/api/monitors').set(authed(b.token))).body.monitors).toHaveLength(0);
  });

  test('invalid ObjectId -> 400, not a crash', async () => {
    const { token } = await signUp();
    const res = await request(app).get('/api/monitors/not-an-id').set(authed(token));
    expect(res.status).toBe(400);
  });
});

describe('checks and incidents', () => {
  async function setup() {
    const { token, user } = await signUp();
    const m = await Monitor.create({ user: user.id, name: 'Site', url: 'https://example.com' });
    return { token, m };
  }

  test('full lifecycle: up -> down opens ONE incident -> up resolves it', async () => {
    const { token, m } = await setup();

    let res = await request(app).post(`/api/monitors/${m._id}/check`).set(authed(token));
    expect(res.body.check.status).toBe('up');
    expect(await Incident.countDocuments()).toBe(0);

    mockFake.mode = { status: 503, throwCode: null };
    await request(app).post(`/api/monitors/${m._id}/check`).set(authed(token));
    await request(app).post(`/api/monitors/${m._id}/check`).set(authed(token)); // still down
    let open = await request(app).get('/api/incidents?status=open').set(authed(token));
    expect(open.body.incidents).toHaveLength(1);
    expect(open.body.incidents[0].cause).toMatch(/503/);

    const dash = await request(app).get('/api/dashboard').set(authed(token));
    expect(dash.body.summary).toMatchObject({ total: 1, down: 1, openIncidents: 1 });

    mockFake.mode = { status: 200, throwCode: null };
    await request(app).post(`/api/monitors/${m._id}/check`).set(authed(token));
    open = await request(app).get('/api/incidents?status=open').set(authed(token));
    expect(open.body.incidents).toHaveLength(0);
    const resolved = await request(app).get('/api/incidents?status=resolved').set(authed(token));
    expect(resolved.body.incidents).toHaveLength(1);
    expect(resolved.body.incidents[0].resolvedAt).toBeTruthy();
  });

  test('network error is recorded as down with the error code', async () => {
    const { token, m } = await setup();
    mockFake.mode = { status: 200, throwCode: 'ENOTFOUND' };
    const res = await request(app).post(`/api/monitors/${m._id}/check`).set(authed(token));
    expect(res.body.check).toMatchObject({ status: 'down', error: 'ENOTFOUND' });
  });

  test('stats and checks endpoints', async () => {
    const { token, m } = await setup();
    await request(app).post(`/api/monitors/${m._id}/check`).set(authed(token));
    mockFake.mode = { status: 500, throwCode: null };
    await request(app).post(`/api/monitors/${m._id}/check`).set(authed(token));
    const stats = await request(app).get(`/api/monitors/${m._id}/stats`).set(authed(token));
    expect(stats.body.stats).toMatchObject({ checks24h: 2, uptime24h: 50 });
    const checks = await request(app).get(`/api/monitors/${m._id}/checks?limit=1`).set(authed(token));
    expect(checks.body.checks).toHaveLength(1);
  });

  test('bad incident status filter -> 400', async () => {
    const { token } = await signUp();
    const res = await request(app).get('/api/incidents?status=banana').set(authed(token));
    expect(res.status).toBe(400);
  });
});

describe('scheduler tick', () => {
  test('checks due monitors only', async () => {
    const { user } = await signUp();
    const due = await Monitor.create({ user: user.id, name: 'Due', url: 'https://a.example.com' });
    const recent = await Monitor.create({
      user: user.id, name: 'Recent', url: 'https://b.example.com', lastCheckedAt: new Date(), status: 'up',
    });
    const paused = await Monitor.create({ user: user.id, name: 'Paused', url: 'https://c.example.com', active: false });

    await checker.tick();

    expect(await Check.countDocuments({ monitor: due._id })).toBe(1);
    expect(await Check.countDocuments({ monitor: recent._id })).toBe(0);
    expect(await Check.countDocuments({ monitor: paused._id })).toBe(0);
  });
});
