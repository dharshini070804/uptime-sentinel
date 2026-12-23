const mongoose = require('mongoose');

const checkSchema = new mongoose.Schema({
  monitor: { type: mongoose.Schema.Types.ObjectId, ref: 'Monitor', required: true },
  status: { type: String, enum: ['up', 'down'], required: true },
  statusCode: { type: Number, default: null },
  responseMs: { type: Number, default: null },
  error: { type: String, default: null },
  checkedAt: { type: Date, default: Date.now },
});

// Most queries are "latest checks for monitor X"
checkSchema.index({ monitor: 1, checkedAt: -1 });
// Keep 30 days of history; MongoDB removes older documents automatically (TTL index).
checkSchema.index({ checkedAt: 1 }, { expireAfterSeconds: 60 * 60 * 24 * 30 });

module.exports = mongoose.model('Check', checkSchema);
