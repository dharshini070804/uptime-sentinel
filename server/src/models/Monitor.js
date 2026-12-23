const mongoose = require('mongoose');

const monitorSchema = new mongoose.Schema(
  {
    user: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    name: { type: String, required: true, trim: true, maxlength: 80 },
    url: { type: String, required: true, trim: true },
    intervalSeconds: { type: Number, required: true, default: 60, min: 30, max: 3600 },
    expectedStatus: { type: Number, default: 200 },
    active: { type: Boolean, default: true },
    // 'unknown' until the first check has run
    status: { type: String, enum: ['up', 'down', 'unknown'], default: 'unknown' },
    lastCheckedAt: { type: Date, default: null },
    lastResponseMs: { type: Number, default: null },
  },
  { timestamps: true }
);

module.exports = mongoose.model('Monitor', monitorSchema);
