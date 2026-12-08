// Copyright (c) 2026 Kliff Technologies. Created by Rahul Singh (@itxrahulsingh).

export type StorageType = "s3" | "gcs" | "none";

export type StorageConfig =
  | { type: "none" }
  | {
      type: "s3";
      bucket: string;
      region: string;
      accessKey: string;
      secret: string;
      endpoint?: string;       // custom S3-compatible server URL
      forcePathStyle?: boolean; // required for most custom S3 servers
    }
  | {
      type: "gcs";
      bucket: string;
      credentials: string; // JSON key file content (service account)
    };

export type AppConfig = {
  host: string;
  port: number;
  nodeEnv: "development" | "test" | "production";
  logLevel: "fatal" | "error" | "warn" | "info" | "debug" | "trace" | "silent";
  databaseUrl: string;
  redisUrl: string | undefined;
  livekitUrl: string;
  livekitApiUrl: string;
  livekitApiKey: string;
  livekitApiSecret: string;
  livekitWebhookSecret: string;
  apiTokenSecret: string;
  adminJwtSecret: string;
  nodeAgentSecret: string | undefined;
  storage: StorageConfig;
};

const allowedEnvironments = new Set(["development", "test", "production"]);
const allowedLogLevels = new Set(["fatal", "error", "warn", "info", "debug", "trace", "silent"]);

function requireInProduction(env: NodeJS.ProcessEnv, key: string, nodeEnv: string): string {
  const value = env[key];
  if (nodeEnv === "production" && (!value || value.trim() === "")) {
    throw new Error(`${key} is required in production`);
  }
  return value ?? "";
}

export function loadConfig(env: NodeJS.ProcessEnv = process.env): AppConfig {
  const rawPort = env.PORT ?? "8080";
  const port = Number(rawPort);
  const nodeEnv = env.NODE_ENV ?? "development";
  const logLevel = env.LOG_LEVEL ?? "info";

  if (!Number.isInteger(port) || port < 1 || port > 65535) {
    throw new Error("PORT must be an integer between 1 and 65535");
  }

  if (!allowedEnvironments.has(nodeEnv)) {
    throw new Error("NODE_ENV must be development, test or production");
  }

  if (!allowedLogLevels.has(logLevel)) {
    throw new Error("LOG_LEVEL is not supported");
  }

  const databaseUrl =
    env.DATABASE_URL ??
    (nodeEnv === "production"
      ? (() => { throw new Error("DATABASE_URL is required in production"); })()
      : "postgres://kliff_rtc:dev@localhost:5432/kliff_rtc");

  const apiTokenSecret = env.API_TOKEN_SECRET ?? "";
  if (nodeEnv === "production" && apiTokenSecret.length < 32) {
    throw new Error("API_TOKEN_SECRET must be at least 32 characters in production");
  }

  const adminJwtSecret = env.ADMIN_JWT_SECRET ?? "dev-jwt-secret-change-me";
  if (nodeEnv === "production" && adminJwtSecret.length < 32) {
    throw new Error("ADMIN_JWT_SECRET must be at least 32 characters in production");
  }

  return {
    host: env.HOST ?? "0.0.0.0",
    port,
    nodeEnv: nodeEnv as AppConfig["nodeEnv"],
    logLevel: logLevel as AppConfig["logLevel"],
    databaseUrl,
    redisUrl: env.REDIS_URL,
    // Support both RTC_* (new canonical) and LIVEKIT_* (legacy) env var names.
    livekitUrl: requireInProduction(env, "RTC_EXTERNAL_URL", nodeEnv) || env["LIVEKIT_URL"] || "wss://rtc.example.com",
    livekitApiUrl: requireInProduction(env, "RTC_API_URL", nodeEnv) || env["LIVEKIT_API_URL"] || "https://rtc.example.com",
    livekitApiKey: env["RTC_API_KEY"] || requireInProduction(env, "LIVEKIT_API_KEY", nodeEnv),
    livekitApiSecret: env["RTC_API_SECRET"] || requireInProduction(env, "LIVEKIT_API_SECRET", nodeEnv),
    livekitWebhookSecret: env["RTC_WEBHOOK_SECRET"] || requireInProduction(env, "LIVEKIT_WEBHOOK_SECRET", nodeEnv),
    apiTokenSecret,
    adminJwtSecret,
    nodeAgentSecret: env.NODE_AGENT_SECRET || undefined,
    storage: loadStorageConfig(env),
  };
}

function loadStorageConfig(env: NodeJS.ProcessEnv): StorageConfig {
  const type = (env["STORAGE_TYPE"] ?? "none") as StorageType;

  if (type === "s3") {
    const bucket = env["S3_BUCKET"] ?? "";
    const region = env["S3_REGION"] ?? "us-east-1";
    const accessKey = env["S3_ACCESS_KEY"] ?? "";
    const secret = env["S3_SECRET_KEY"] ?? "";
    if (!bucket || !accessKey || !secret) {
      throw new Error("S3_BUCKET, S3_ACCESS_KEY and S3_SECRET_KEY are required when STORAGE_TYPE=s3");
    }
    return {
      type: "s3",
      bucket,
      region,
      accessKey,
      secret,
      ...(env["S3_ENDPOINT"] ? { endpoint: env["S3_ENDPOINT"] } : {}),
      ...(env["S3_FORCE_PATH_STYLE"] === "true" ? { forcePathStyle: true as const } : {}),
    };
  }

  if (type === "gcs") {
    const bucket = env["GCS_BUCKET"] ?? "";
    const credentials = env["GCS_CREDENTIALS"] ?? "";
    if (!bucket || !credentials) {
      throw new Error("GCS_BUCKET and GCS_CREDENTIALS are required when STORAGE_TYPE=gcs");
    }
    return { type: "gcs", bucket, credentials };
  }

  return { type: "none" };
}
