const Incident = require('../models/Incident');
const Monitor = require('../models/Monitor');
const AppError = require('../utils/AppError');
const asyncHandler = require('../utils/asyncHandler');

const list = asyncHandler(async (req, res) => {
  const filter = { user: req.user._id };
  if (req.query.status) {
    if (!['open', 'resolved'].includes(req.query.status)) throw new AppError('status must be open or resolved', 400);
    filter.status = req.query.status;
  }
  if (req.query.monitor) filter.monitor = req.query.monitor;
  const incidents = await Incident.find(filter).sort({ startedAt: -1 }).limit(100).populate('monitor', 'name url');
  res.json({ incidents });
});

const dashboard = asyncHandler(async (req, res) => {
  const [monitors, openIncidents] = await Promise.all([
    Monitor.find({ user: req.user._id }).select('status active'),
    Incident.countDocuments({ user: req.user._id, status: 'open' }),
  ]);
  const count = (s) => monitors.filter((m) => m.status === s).length;
  res.json({
    summary: { total: monitors.length, up: count('up'), down: count('down'), unknown: count('unknown'), openIncidents },
  });
});

module.exports = { list, dashboard };
