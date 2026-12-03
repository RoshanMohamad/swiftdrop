import { createServer } from "node:http";
import { Redis } from "ioredis";
import { createDatabase } from "@swiftdrop/db";
import { createApp } from "./app.js";
import { createInternalApp } from "./internal-app.js";
import { loadConfig } from "./shared/config.js";
import { createTokenService } from "./modules/auth/jwt.js";
import { createAuthMailer } from "./modules/auth/mail.js";
import pino from "pino";
import { REDACT_PATHS } from "./shared/logger.js";
import { startParcelEventWorkers } from "./modules/parcels/events.js";
import { ReceiptService } from "./modules/receipts/service.js";
import { MerchantsService } from "./modules/merchants/index.js";
import {
  createRealtimeGateway,
  startRealtimeConsumer,
} from "./modules/realtime/index.js";
const config = loadConfig();
const db = createDatabase(config.DATABASE_URL);
const redis = new Redis(config.REDIS_URL, {
  maxRetriesPerRequest: 1,
  enableOfflineQueue: false,
  connectTimeout: 3000,
});
redis.on("error", () => {
  /* request/readiness paths report safe failures */
});
const tokens = await createTokenService(config);
const logger = pino({
  redact: { paths: REDACT_PATHS, censor: "[REDACTED]" },
});
const workerState = { connected: false };
const realtimeWorkerState = { connected: false };
const readinessState = {
  get connected() {
    return workerState.connected;
  },
  get realtimeConnected() {
    return realtimeWorkerState.connected;
  },
};
const { app, service } = createApp({
  db,
  redis,
  config,
  tokens,
  mailer: createAuthMailer(
    config.SMTP_HOST
      ? {
          host: config.SMTP_HOST,
          port: config.SMTP_PORT,
          secure: config.SMTP_SECURE,
          ...(config.SMTP_USER && config.SMTP_PASS
            ? { auth: { user: config.SMTP_USER, pass: config.SMTP_PASS } }
            : {}),
        }
      : config.SMTP_URL,
    `SwiftDrop <${config.AUTH_EMAIL_FROM}>`,
  ),
  logger,
  workerState: readinessState,
  receipts: new ReceiptService(db, config),
});
const webhookMerchants = new MerchantsService(db, tokens, config.oauthSecret);
const internalApp = createInternalApp({
  db,
  config,
  logger,
  webhookTargetFor: (merchantId) =>
    webhookMerchants.webhookTargetForDelivery(merchantId),
});
const workers = startParcelEventWorkers(
  db,
  config.RABBITMQ_URL,
  logger,
  workerState,
  new ReceiptService(db, config),
);
const server = createServer(app);
const realtime = await createRealtimeGateway({
  server,
  db,
  redis,
  auth: service,
  origin: config.APP_ORIGIN,
  logger,
});
const realtimeConsumer = startRealtimeConsumer({
  url: config.RABBITMQ_URL,
  logger,
  publish: realtime.publish,
  state: realtimeWorkerState,
});
server.listen(config.PORT, config.HOST, () =>
  console.log(
    `SwiftDrop API listening at http://${config.HOST}:${config.PORT}`,
  ),
);
const internalServer = internalApp.listen(
  config.INTERNAL_PORT,
  config.INTERNAL_HOST,
  () =>
    console.log(
      `SwiftDrop internal API listening at http://${config.INTERNAL_HOST}:${config.INTERNAL_PORT}`,
    ),
);
let stopping = false;
async function shutdown() {
  if (stopping) return;
  stopping = true;
  const timeout = setTimeout(() => process.exit(1), 10000);
  timeout.unref();
  try {
    await realtimeConsumer.stop();
    // Closing Socket.IO also closes the public HTTP server it is attached to.
    await Promise.all([
      realtime.close(),
      new Promise<void>((done, fail) =>
        internalServer.close((error) => (error ? fail(error) : done())),
      ),
    ]);
    await workers.stop();
    await db.$disconnect();
    redis.disconnect();
    clearTimeout(timeout);
    process.exit(0);
  } catch {
    process.exit(1);
  }
}
process.on("SIGINT", () => {
  void shutdown();
});
process.on("SIGTERM", () => {
  void shutdown();
});
