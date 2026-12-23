const axios = require('axios');
const Monitor = require('../models/Monitor');
const Check = require('../models/Check');
const Incident = require('../models/Incident');

/**
 * Pure decision function (unit-tested without a database).
 * Given the latest probe result and whether an incident is already open,
 * decide what to do with incidents.
 */
function decideIncidentAction({ resultStatus, hasOpenIncident }) {
  if (resultStatus === 'down' && !hasOpenIncident) return 'open';
  if (resultStatus === 'up' && hasOpenIncident) return 'resolve';
  return 'none';
}

/** Probe a URL once. Never throws - network failures become a "down" result. */
async function probe({ url, expectedStatus = 200 }, httpClient = axios) {
  const started = Date.now();
  try {
    const res = await httpClient.get(url, {
      timeout: Number(process.env.CHECK_TIMEOUT_MS) || 10000,
      maxRedirects: 5,
      validateStatus: () => true, // we judge the status code ourselves
      responseType: 'text',
      maxContentLength: 1024 * 1024,
      headers: { 'User-Agent': 'UptimeSentinel/1.0' },
    });
    const responseMs = Date.now() - started;
    const up = res.status === expectedStatus;
    return {
      status: up ? 'up' : 'down',
      statusCode: res.status,
      responseMs,
      error: up ? null : `Expected status ${expectedStatus}, got ${res.status}`,
    };
  } catch (err) {
    return {
      status: 'down',
      statusCode: null,
      responseMs: Date.now() - started,
      error: err.code === 'ECONNABORTED' ? 'Request timed out' : err.code || err.message,
    };
  }
}

/** Probe a monitor, store the check, update the monitor and open/resolve incidents. */
async function runCheck(monitor, httpClient = axios) {
  const result = await probe(monitor, httpClient);
  const now = new Date();

  const check = await Check.create({ monitor: monitor._id, ...result, checkedAt: now });

  monitor.status = result.status;
  monitor.lastCheckedAt = now;
  monitor.lastResponseMs = result.responseMs;
  await monitor.save();

  const openIncident = await Incident.findOne({ monitor: monitor._id, status: 'open' });
  const action = decideIncidentAction({ resultStatus: result.status, hasOpenIncident: !!openIncident });

  if (action === 'open') {
    await Incident.create({
      monitor: monitor._id,
      user: monitor.user,
      cause: result.error || 'Monitor is down',
      startedAt: now,
    });
  } else if (action === 'resolve') {
    openIncident.status = 'resolved';
    openIncident.resolvedAt = now;
    await openIncident.save();
  }
  return check;
}

// ---- Scheduler -------------------------------------------------------------
const inFlight = new Set(); // monitor ids currently being probed (prevents overlap)
let timer = null;

async function tick(httpClient = axios) {
  const now = Date.now();
  const due = await Monitor.find({
    active: true,
    $expr: {
      $or: [
        { $eq: ['$lastCheckedAt', null] },
        { $lte: [{ $add: ['$lastCheckedAt', { $multiply: ['$intervalSeconds', 1000] }] }, new Date(now)] },
      ],
    },
  });

  await Promise.all(
    due
      .filter((m) => !inFlight.has(String(m._id)))
      .map(async (m) => {
        inFlight.add(String(m._id));
        try {
          await runCheck(m, httpClient);
        } catch (err) {
          console.error(`Check failed for monitor ${m._id}:`, err.message);
        } finally {
          inFlight.delete(String(m._id));
        }
      })
  );
}

function startScheduler(tickMs = Number(process.env.SCHEDULER_TICK_MS) || 10000) {
  if (timer) return;
  timer = setInterval(() => tick().catch((e) => console.error('Scheduler tick error:', e.message)), tickMs);
  console.log(`Scheduler started (tick every ${tickMs}ms)`);
}

function stopScheduler() {
  if (timer) clearInterval(timer);
  timer = null;
}

module.exports = { decideIncidentAction, probe, runCheck, tick, startScheduler, stopScheduler };
