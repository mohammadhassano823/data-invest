import 'dotenv/config';

function required(name: string, fallback?: string): string {
  const v = process.env[name] ?? fallback;
  if (v === undefined || v === '') throw new Error(`Missing environment variable ${name}`);
  return v;
}

const appEnv = process.env.APP_ENV ?? 'development';

export const env = {
  nodeEnv: process.env.NODE_ENV ?? 'development',
  appEnv, // development | staging | production
  isProduction: appEnv === 'production',
  /** Lets developers try money flows before the legal documents exist. Ignored in production. */
  testMode: process.env.TEST_MODE === '1' && appEnv !== 'production',
  port: Number(process.env.PORT ?? 4000),
  databaseUrl: required('DATABASE_URL'),
  /** Only the automatic tests set this: they run in their own schema so real data is never touched. */
  dbSchema: process.env.DB_SCHEMA || undefined,
  redisUrl: process.env.REDIS_URL ?? 'redis://localhost:6379',
  jwtAccessSecret: required('JWT_ACCESS_SECRET'),
  fieldEncryptionKey: required('FIELD_ENCRYPTION_KEY'),
  hmacKey: required('HMAC_KEY'),
  /** host:port of a ClamAV server. When set, every upload is virus-scanned. */
  clamavHost: process.env.CLAMAV_HOST || undefined,
  smtpHost: process.env.SMTP_HOST ?? 'localhost',
  smtpPort: Number(process.env.SMTP_PORT ?? 1025),
  smtpUser: process.env.SMTP_USER,
  smtpPass: process.env.SMTP_PASS,
  enquiryTo: process.env.ENQUIRY_TO || process.env.SMTP_USER, // where website contact messages are emailed when no company email is set
  mailFrom: process.env.MAIL_FROM ?? 'DataNexaPro <no-reply@datainvest.local>',
  s3Endpoint: process.env.S3_ENDPOINT,
  s3Region: process.env.S3_REGION ?? 'ap-southeast-5',
  s3Bucket: process.env.S3_BUCKET ?? 'datainvest-private',
  s3AccessKey: process.env.S3_ACCESS_KEY ?? '',
  s3SecretKey: process.env.S3_SECRET_KEY ?? '',
  webOrigins: (process.env.WEB_ORIGINS ?? 'http://localhost:3000').split(',').map((s) => s.trim()),
};

if (env.isProduction) {
  if (process.env.THROTTLE_OFF === '1') throw new Error('THROTTLE_OFF must never be set in production');
  if (process.env.TEST_MODE === '1') throw new Error('TEST_MODE must never be set in production');
  if (env.webOrigins.some((o) => !o.startsWith('https://'))) throw new Error('WEB_ORIGINS must all be https:// in production');
  if (!env.s3Endpoint && !process.env.AWS_REGION && !process.env.S3_ACCESS_KEY) throw new Error('Set the S3 file storage for production');
  if (env.smtpHost === 'localhost') throw new Error('Set a real email server (SMTP_HOST) for production');
  if (/^(.)\1+$/.test(env.jwtAccessSecret) || /test|change|secret/i.test(env.jwtAccessSecret)) throw new Error('JWT_ACCESS_SECRET looks like a placeholder');
  if (env.jwtAccessSecret.length < 32 || env.hmacKey.length < 32) {
    throw new Error('Secrets are too short for production');
  }
  if (/^0+$/.test(env.fieldEncryptionKey)) throw new Error('Set a real FIELD_ENCRYPTION_KEY for production');
}
if (!/^[0-9a-fA-F]{64}$/.test(env.fieldEncryptionKey)) {
  throw new Error('FIELD_ENCRYPTION_KEY must be 64 hex characters (32 bytes)');
}
