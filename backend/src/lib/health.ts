import type { PrismaClient } from "@prisma/client";
import { rpc } from "@stellar/stellar-sdk";
import RedisClient from "./redis";
import { config } from "../config";
import { getHorizonListenerHealth } from "../services/horizon-listener.service";

export type DependencyHealthStatus = "ok" | "error" | "degraded";
export type HorizonListenerStatus = "connected" | "degraded" | "down";

export type HealthResponse = {
  status: "ok" | "degraded";
  service: "stellarmarket-api";
  uptime?: number;
  version?: string;

  checks: {
    database: DependencyHealthStatus;
    redis: DependencyHealthStatus;
    sorobanRpc: DependencyHealthStatus;
    horizonListener: HorizonListenerStatus;
  };
};

export async function getHealthStatus(
  prisma: Pick<PrismaClient, "$queryRawUnsafe">,
): Promise<HealthResponse> {
  const checks: HealthResponse["checks"] = {
    database: "ok",
    redis: "ok",
    sorobanRpc: "ok",
    horizonListener: getHorizonListenerHealth(),
  };

  // Run all three checks concurrently so a slow dependency doesn't delay the others (#1957).
  const [dbResult, redisResult, rpcResult] = await Promise.allSettled([
    prisma.$queryRawUnsafe("SELECT 1"),
    (async () => {
      if (!RedisClient.isRedisConnected()) await RedisClient.connect();
      await RedisClient.getInstance().ping();
    })(),
    new rpc.Server(config.stellar.rpcUrl).getHealth(),
  ]);

  if (dbResult.status === "rejected") checks.database = "error";
  if (redisResult.status === "rejected") checks.redis = "error";
  if (rpcResult.status === "rejected") checks.sorobanRpc = "error";

  // Database, Redis, and Soroban RPC are critical; horizon listener "down" is also critical
  const criticalHealthy =
    checks.database === "ok" &&
    checks.redis === "ok" &&
    checks.sorobanRpc === "ok" &&
    checks.horizonListener !== "down";

  return {
    status: criticalHealthy ? "ok" : "degraded",
    service: "stellarmarket-api",
    uptime: Math.floor(process.uptime()),
    version: config.version,
    checks,
  };
}
