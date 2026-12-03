import { z } from "zod";
import type { ConfirmChannel, ConsumeMessage } from "amqplib";
import { correlationIdFromHeaders } from "@swiftdrop/contracts";
import { createDatabase } from "@swiftdrop/db";
import {
  NOTIFICATION_REDELIVERIES,
  QUEUES,
  createLogger,
  declareTopology,
  loadWorkspaceEnv,
  onShutdown,
  resolveWorkspacePath,
  runWithBroker,
  startHealthServer,
} from "@swiftdrop/messaging";
import { HttpContactLookup } from "./lookup.js";
import { NotificationProcessor, type Disposition } from "./processor.js";
import {
  MockSmsSender,
  SmtpEmailSender,
  createChannelSender,
} from "./senders.js";
import { settle } from "./settle.js";
import { PrismaProgressStore } from "./store.js";

const env = z
  .object({
    DATABASE_URL: z.url(),
    RABBITMQ_URL: z.url().default("amqp://guest:guest@localhost:5672"),
    SMTP_URL: z.string().default("smtp://localhost:1025"),
    SMTP_HOST: z.string().min(1).optional(),
    SMTP_PORT: z.coerce.number().int().min(1).max(65535).default(1025),
    SMTP_SECURE: z
      .enum(["true", "false"])
      .default("false")
      .transform((value) => value === "true"),
    SMTP_USER: z.string().min(1).optional(),
    SMTP_PASS: z.string().min(1).optional(),
    CORE_INTERNAL_URL: z.url().default("http://127.0.0.1:3001"),
    APP_ORIGIN: z.url().default("http://localhost:5173"),
    NOTIFICATION_SVC_PORT: z.coerce
      .number()
      .int()
      .min(1)
      .max(65535)
      .default(3103),
    NOTIFICATION_SIGNER_FILE: z
      .string()
      .default(".local/services/notification-svc/signer.json"),
    NODE_ENV: z
      .enum(["development", "test", "production"])
      .default("development"),
  })
  .parse(loadWorkspaceEnv());

if (
  env.NODE_ENV === "production" &&
  env.RABBITMQ_URL === "amqp://guest:guest@localhost:5672"
)
  throw new Error("Production refuses the default RabbitMQ credential.");

const logger = createLogger("notification-svc");
const db = createDatabase(env.DATABASE_URL);
if (Boolean(env.SMTP_USER) !== Boolean(env.SMTP_PASS))
  throw new Error("SMTP_USER and SMTP_PASS must be configured together.");
if (
  env.NODE_ENV === "production" &&
  (!env.SMTP_HOST || !env.SMTP_USER || !env.SMTP_PASS)
)
  throw new Error("Production requires SMTP_HOST, SMTP_USER, and SMTP_PASS.");
const processor = new NotificationProcessor({
  store: new PrismaProgressStore(db),
  lookup: new HttpContactLookup({
    baseUrl: env.CORE_INTERNAL_URL,
    signerFile: resolveWorkspacePath(env.NOTIFICATION_SIGNER_FILE),
  }),
  sender: createChannelSender({
    EMAIL: new SmtpEmailSender(
      env.SMTP_HOST
        ? {
            host: env.SMTP_HOST,
            port: env.SMTP_PORT,
            secure: env.SMTP_SECURE,
            ...(env.SMTP_USER && env.SMTP_PASS
              ? { auth: { user: env.SMTP_USER, pass: env.SMTP_PASS } }
              : {}),
          }
        : env.SMTP_URL,
    ),
    SMS: new MockSmsSender(logger),
  }),
  appOrigin: env.APP_ORIGIN,
  logger,
});

let connected = false;
const abort = new AbortController();

async function consume(channel: ConfirmChannel) {
  const inflight = new Set<Promise<void>>();
  await channel.prefetch(8);
  const { consumerTag } = await channel.consume(
    QUEUES.notifications,
    (message: ConsumeMessage | null) => {
      if (!message) return;
      const work = (async () => {
        const disposition: Disposition = await processor.handle(
          message.content,
          correlationIdFromHeaders(message.properties.headers),
        );
        // Poison and exhausted retries go to the DLQ through the queue's dead-letter policy.
        await settle(channel, message, disposition, {
          queue: QUEUES.notifications,
          maxRetries: NOTIFICATION_REDELIVERIES,
          delayMs: 2000, // no hot loop while a dependency is down
        });
      })();
      inflight.add(work);
      void work.finally(() => inflight.delete(work));
    },
  );
  return async () => {
    await channel.cancel(consumerTag).catch(() => undefined);
    await Promise.allSettled([...inflight]);
  };
}

const broker = runWithBroker({
  url: env.RABBITMQ_URL,
  logger,
  signal: abort.signal,
  onState: (state) => {
    connected = state;
  },
  session: async (connection, { closed, signal }) => {
    // Confirm channel: a retry republish must be confirmed before the original is acked.
    const channel = await connection.createConfirmChannel();
    channel.on("error", () => undefined);
    await declareTopology(channel);
    const stop = await consume(channel);
    await Promise.race([
      closed,
      new Promise<void>((resolve) =>
        signal.addEventListener("abort", () => resolve(), { once: true }),
      ),
    ]);
    await stop();
  },
});

const health = await startHealthServer({
  port: env.NOTIFICATION_SVC_PORT,
  ready: async () => {
    await db.$queryRaw`SELECT 1`;
    return connected;
  },
});
logger.info({ event: "started", port: env.NOTIFICATION_SVC_PORT });

onShutdown(async () => {
  abort.abort();
  await broker;
  await new Promise<void>((resolve) => health.close(() => resolve()));
  await db.$disconnect();
}, logger);
