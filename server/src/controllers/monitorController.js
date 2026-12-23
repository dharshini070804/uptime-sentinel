const { z } = require('zod');
const Monitor = require('../models/Monitor');
const Check = require('../models/Check');
const Incident = require('../models/Incident');
const AppError = require('../utils/AppError');
const asyncHandler = require('../utils/asyncHandler');
const { validateMonitorUrl } = require('../utils/urlSafety');
const { runCheck } = require('../services/checker');

const baseSchema = z.object({
  name: z.string().trim().min(1, 'Name is required').max(80),
  url: z.string().trim().superRefine((val, ctx) => {
    const problem = validateMonitorUrl(val);
    if (problem) ctx.addIssue({ code: 'custom', message: problem });
  }),
  intervalSeconds: z.number().int().min(30, 'Minimum interval is 30s').max(3600, 'Maximum interval is 3600s').default(60),
  expectedStatus: z.number().int().min(100).max(599).default(200),
  active: z.boolean().optional(),
});
const createSchema = baseSchema;
// For updates every field is optional and defaults are not re-applied.
const updateSchema = z
  .object({
    name: baseSchema.shape.name.optional(),
    url: baseSchema.shape.url.optional(),
    intervalSeconds: z.number().int().min(30).max(3600).optional(),
    expectedStatus: z.number().int().min(100).max(599).optional(),
    active: z.boolean().optional(),
  })
  .refine((v) => Object.keys(v).length > 0, { message: 'Provide at least one field to update' });

// Every lookup is scoped to the logged-in user, so one user can never read another's monitor.
async function findOwned(req) {
  const monitor = await Monitor.findOne({ _id: req.params.id, user: req.user._id });
  if (!monitor) throw new AppError('Monitor not found', 404);
  return monitor;
}

const list = asyncHandler(async (req, res) => {
  const monitors = await Monitor.find({ user: req.user._id }).sort({ createdAt: -1 });
  res.json({ monitors });
});

const create = asyncHandler(async (req, res) => {
  const monitor = await Monitor.create({ ...req.body, user: req.user._id });
  // First probe immediately so the dashboard isn't empty; failures here must not fail the request.
  runCheck(monitor).catch((e) => console.error('Initial check failed:', e.message));
  res.status(201).json({ monitor });
});

const getOne = asyncHandler(async (req, res) => {
  res.json({ monitor: await findOwned(req) });
});

const update = asyncHandler(async (req, res) => {
  const monitor = await findOwned(req);
  Object.assign(monitor, req.body);
  await monitor.save();
  res.json({ monitor });
});

const remove = asyncHandler(async (req, res) => {
  const monitor = await findOwned(req);
  await Promise.all([
    Check.deleteMany({ monitor: monitor._id }),
    Incident.deleteMany({ monitor: monitor._id }),
    monitor.deleteOne(),
  ]);
  res.status(204).end();
});

const checkNow = asyncHandler(async (req, res) => {
  const monitor = await findOwned(req);
  const check = await runCheck(monitor);
  res.json({ check, monitor });
});

const checks = asyncHandler(async (req, res) => {
  const monitor = await findOwned(req);
  const limit = Math.min(Math.max(parseInt(req.query.limit, 10) || 50, 1), 200);
  const items = await Check.find({ monitor: monitor._id }).sort({ checkedAt: -1 }).limit(limit);
  res.json({ checks: items });
});

const stats = asyncHandler(async (req, res) => {
  const monitor = await findOwned(req);
  const since = new Date(Date.now() - 24 * 60 * 60 * 1000);
  const [agg] = await Check.aggregate([
    { $match: { monitor: monitor._id, checkedAt: { $gte: since } } },
    {
      $group: {
        _id: null,
        total: { $sum: 1 },
        up: { $sum: { $cond: [{ $eq: ['$status', 'up'] }, 1, 0] } },
        avgResponseMs: { $avg: '$responseMs' },
      },
    },
  ]);
  const total = agg?.total || 0;
  res.json({
    stats: {
      checks24h: total,
      uptime24h: total ? Math.round((agg.up / total) * 10000) / 100 : null,
      avgResponseMs24h: total ? Math.round(agg.avgResponseMs) : null,
    },
  });
});

module.exports = { createSchema, updateSchema, list, create, getOne, update, remove, checkNow, checks, stats };
