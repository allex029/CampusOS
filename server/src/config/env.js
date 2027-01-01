import 'dotenv/config';
import { z } from 'zod';

const envSchema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  PORT: z.coerce.number().int().min(1).max(65535).default(5000),
  LOG_LEVEL: z.enum(['fatal', 'error', 'warn', 'info', 'debug', 'trace', 'silent']).default('info'),
  CLIENT_URL: z.string().default('http://localhost:5173'),
  CORS_ORIGINS: z.string().default('http://localhost:5173,http://localhost:3000'),
  DEFAULT_TIMEZONE: z.string().default('Asia/Kolkata'),
  ALLOW_TEST_STUBS: z
    .enum(['true', 'false'])
    .optional()
    .default('false')
    .transform((v) => v === 'true'),
  EMBEDDED_WORKER: z
    .enum(['true', 'false'])
    .optional()
    .default('false')
    .transform((v) => v === 'true'),

  MONGO_URI: z.string().default('mongodb://localhost:27017/campusos'),
  MONGO_DB_NAME: z.string().default('campusos'),

  REDIS_URL: z.string().default('redis://localhost:6379'),
  REDIS_CACHE_TTL_DASHBOARD: z.coerce.number().int().positive().default(120),
  REDIS_CACHE_TTL_ATTENDANCE: z.coerce.number().int().positive().default(300),
  REDIS_CACHE_TTL_ANSWER: z.coerce.number().int().positive().default(3600),

  VECTOR_DB_PROVIDER: z.enum(['chroma', 'weaviate']).optional(),

  CHROMA_URL: z.string().default('http://localhost:8000'),
  CHROMA_API_KEY: z.string().optional().default(''),
  CHROMA_COLLECTION: z.string().default('campusos_chunks'),
  CHROMA_TENANT: z.string().default('default_tenant'),
  CHROMA_DATABASE: z.string().default('default_database'),

  WEAVIATE_URL: z.string().optional().default(''),
  WEAVIATE_API_KEY: z.string().optional().default(''),
  WEAVIATE_COLLECTION: z.string().default('CampusOSChunk'),

  GROQ_API_KEY: z.string().optional().default(''),
  GROQ_MODEL: z.string().default('openai/gpt-oss-20b'),
  GROQ_TIMEOUT_MS: z.coerce.number().int().positive().default(25000),
  GROQ_MAX_RETRIES: z.coerce.number().int().min(0).max(5).default(2),
  GROQ_RPM_LIMIT: z.coerce.number().int().positive().default(10),
  GROQ_RPD_LIMIT: z.coerce.number().int().positive().default(100),
  GROQ_TPM_LIMIT: z.coerce.number().int().positive().default(8000),
  GROQ_TPD_LIMIT: z.coerce.number().int().positive().default(200000),
  SUMMARY_MAX_BATCH_TOKENS: z.coerce.number().int().min(300).max(4000).default(1800),
  SUMMARY_MAX_REDUCE_TOKENS: z.coerce.number().int().min(300).max(4000).default(1600),
  SUMMARY_RESERVED_RPM: z.coerce.number().int().min(0).max(9).default(3),
  SUMMARY_RESERVED_TPM: z.coerce.number().int().min(0).max(6000).default(2000),
  SUMMARY_RESERVED_RPD: z.coerce.number().int().min(0).max(80).default(15),
  SUMMARY_PROVIDER: z.enum(['nvidia', 'groq']).default('nvidia'),
  SUMMARY_FALLBACK: z.enum(['none', 'groq']).default('none'),
  NVIDIA_API_KEY: z.string().optional().default(''),
  NVIDIA_BASE_URL: z.string().default('https://integrate.api.nvidia.com/v1'),
  NVIDIA_MODEL: z.string().default('nvidia/nemotron-3.5-lightning-30b-a3b'),
  NVIDIA_RPM_LIMIT: z.coerce.number().int().positive().default(30),
  NVIDIA_CONCURRENCY: z.coerce.number().int().min(1).max(8).default(2),
  NVIDIA_TIMEOUT_MS: z.coerce.number().int().positive().default(45000),
  NVIDIA_MAX_RETRIES: z.coerce.number().int().min(0).max(5).default(2),
  REDIS_CACHE_TTL_SUMMARY: z.coerce.number().int().positive().default(86400),
  EMBEDDING_MODEL: z.string().default('Xenova/all-MiniLM-L6-v2'),
  EMBEDDING_BATCH_SIZE: z.coerce.number().int().min(1).max(64).default(8),
  RAG_TOP_K: z.coerce.number().int().min(1).max(20).default(5),
  RAG_SIMILARITY_THRESHOLD: z.coerce.number().min(0).max(1).default(0.3),
  RAG_CHUNK_MAX_CHARS: z.coerce.number().int().min(200).max(4000).default(1200),
  RAG_CHUNK_OVERLAP_CHARS: z.coerce.number().int().min(0).max(1000).default(150),
  PROMPT_VERSION: z.string().default('v2'),

  ATTENDANCE_WARN_THRESHOLD: z.coerce.number().min(1).max(100).default(75),
  UPLOAD_MAX_BYTES: z.coerce.number().int().positive().default(10485760),
  ADMIN_EMAILS: z.string().optional().default(''),
  DEFAULT_DAILY_AI_LIMIT: z.coerce.number().int().positive().default(100),

  FIREBASE_PROJECT_ID: z.string().optional().default(''),
  FIREBASE_CLIENT_EMAIL: z.string().optional().default(''),
  FIREBASE_PRIVATE_KEY: z.string().optional().default(''),
  FIREBASE_SERVICE_ACCOUNT_JSON: z.string().optional().default(''),

  RATE_LIMIT_AUTH_MAX: z.coerce.number().int().positive().default(30),
  RATE_LIMIT_UPLOAD_MAX: z.coerce.number().int().positive().default(15),
  RATE_LIMIT_CHAT_MAX: z.coerce.number().int().positive().default(20),
  RATE_LIMIT_WINDOW_MS: z.coerce.number().int().positive().default(60000),
});

export function loadEnv(source = process.env) {
  const parsed = envSchema.safeParse(source);
  if (!parsed.success) {
    const details = parsed.error.issues.map((i) => `${i.path.join('.')}: ${i.message}`).join('; ');
    throw new Error(`Invalid environment configuration: ${details}`);
  }
  const config = parsed.data;
  if (config.NODE_ENV === 'production' && config.ALLOW_TEST_STUBS) {
    throw new Error('ALLOW_TEST_STUBS cannot be enabled when NODE_ENV=production');
  }
  return {
    ...config,
    corsOrigins: config.CORS_ORIGINS.split(',')
      .map((s) => s.trim())
      .filter(Boolean),
    adminEmails: config.ADMIN_EMAILS.split(',')
      .map((s) => s.trim().toLowerCase())
      .filter(Boolean),
    isProd: config.NODE_ENV === 'production',
    isTest: config.NODE_ENV === 'test',
    stubsEnabled: config.NODE_ENV !== 'production' && (config.ALLOW_TEST_STUBS || config.NODE_ENV === 'test'),
  };
}

export const env = loadEnv();
