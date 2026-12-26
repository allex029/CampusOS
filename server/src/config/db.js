import mongoose from 'mongoose';
import { env } from './env.js';
import { logger } from './logger.js';

export async function connectDB(uri = env.MONGO_URI) {
  if (mongoose.connection.readyState === 1) {
    return mongoose.connection;
  }
  mongoose.set('strictQuery', true);
  await mongoose.connect(uri, {
    dbName: env.MONGO_DB_NAME,
    serverSelectionTimeoutMS: 10000,
  });
  logger.info({ dbName: env.MONGO_DB_NAME }, 'MongoDB connected');
  return mongoose.connection;
}

export async function disconnectDB() {
  if (mongoose.connection.readyState !== 0) {
    await mongoose.disconnect();
    logger.info('MongoDB disconnected');
  }
}

export function isMongoReady() {
  return mongoose.connection.readyState === 1;
}
