// Copyright (c) 2026 Kliff Technologies. Created by Rahul Singh (@itxrahulsingh).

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
    livekitUrl: requireInProduction(env, "LIVEKIT_URL", nodeEnv) || "wss://livekit.example.com",
    livekitApiUrl: requireInProduction(env, "LIVEKIT_API_URL", nodeEnv) || "https://livekit.example.com",
    livekitApiKey: requireInProduction(env, "LIVEKIT_API_KEY", nodeEnv),
    livekitApiSecret: requireInProduction(env, "LIVEKIT_API_SECRET", nodeEnv),
    livekitWebhookSecret: requireInProduction(env, "LIVEKIT_WEBHOOK_SECRET", nodeEnv),
    apiTokenSecret,
    adminJwtSecret,
    nodeAgentSecret: env.NODE_AGENT_SECRET || undefined,
  };
}
