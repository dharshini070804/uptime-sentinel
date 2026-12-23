const mongoose = require('mongoose');

const incidentSchema = new mongoose.Schema(
  {
    monitor: { type: mongoose.Schema.Types.ObjectId, ref: 'Monitor', required: true, index: true },
    user: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    status: { type: String, enum: ['open', 'resolved'], default: 'open' },
    cause: { type: String, default: 'Unknown' },
    startedAt: { type: Date, default: Date.now },
    resolvedAt: { type: Date, default: null },
  },
  { timestamps: true }
);

incidentSchema.virtual('durationMs').get(function durationMs() {
  const end = this.resolvedAt || new Date();
  return end - this.startedAt;
});
incidentSchema.set('toJSON', { virtuals: true });

module.exports = mongoose.model('Incident', incidentSchema);
