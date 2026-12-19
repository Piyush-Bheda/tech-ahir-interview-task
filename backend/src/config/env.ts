import dotenv from 'dotenv';
import path from 'path';

dotenv.config({ path: path.resolve(__dirname, '../../.env') });
dotenv.config();

export const env = {
  NODE_ENV: process.env.NODE_ENV || 'development',
  PORT: parseInt(process.env.PORT || '3001', 10),
  DATABASE_URL:
    process.env.DATABASE_URL ||
    'postgresql://postgres:postgres_password@localhost:5432/workflow_engine?schema=public',
  REDIS_URL: process.env.REDIS_URL || 'redis://localhost:6379',
  CORS_ORIGIN: process.env.CORS_ORIGIN || 'http://localhost:5173',
  WORKER_CONCURRENCY: parseInt(process.env.WORKER_CONCURRENCY || '10', 10),
  STEP_MAX_RETRIES: parseInt(process.env.STEP_MAX_RETRIES || '3', 10),
  RECOVERY_INTERVAL_MS: parseInt(process.env.RECOVERY_INTERVAL_MS || '30000', 10),
  AI_PROVIDER: process.env.AI_PROVIDER || 'openai',
  AI_API_KEY: process.env.AI_API_KEY || '',
  AI_MODEL: process.env.AI_MODEL || 'gpt-4o-mini',
  AI_BASE_URL: process.env.AI_BASE_URL || 'https://api.openai.com/v1',
};
