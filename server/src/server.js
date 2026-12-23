require('dotenv').config();
const createApp = require('./app');
const { connectDB } = require('./config/db');
const { startScheduler } = require('./services/checker');

async function main() {
  if (!process.env.JWT_SECRET) throw new Error('JWT_SECRET is not set (copy .env.example to .env)');
  await connectDB(process.env.MONGO_URI);
  console.log('MongoDB connected');
  const port = process.env.PORT || 5000;
  createApp().listen(port, () => console.log(`API listening on http://localhost:${port}`));
  startScheduler();
}

main().catch((err) => {
  console.error('Failed to start:', err.message);
  process.exit(1);
});
