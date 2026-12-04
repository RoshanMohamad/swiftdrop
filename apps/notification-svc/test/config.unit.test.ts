import { describe, expect, it } from "@jest/globals";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { parseNotificationConfig } from "../src/config.js";

const root = resolve("/workspace/root");
const base = { DATABASE_URL: "postgresql://u:p@localhost:5433/swiftdrop" };

describe("parseNotificationConfig", () => {
  it("applies local defaults and resolves the signer file against the workspace root", () => {
    const config = parseNotificationConfig(base, root);
    expect(config.NOTIFICATION_PORT).toBe(3002);
    expect(config.SMTP_URL).toBe("smtp://localhost:1025");
    expect(config.SMTP_PORT).toBe(1025);
    expect(config.SMTP_SECURE).toBe(false);
    expect(config.signerMetadataFile).toBe(
      resolve(root, ".local/services/notification-svc/signer.json"),
    );
  });

  it("parses separate authenticated SMTP settings", () => {
    const config = parseNotificationConfig(
      {
        ...base,
        SMTP_HOST: "smtp.gmail.com",
        SMTP_PORT: "587",
        SMTP_SECURE: "false",
        SMTP_USER: "sender@gmail.com",
        SMTP_PASS: "app-password",
      },
      root,
    );
    expect(config).toMatchObject({
      SMTP_HOST: "smtp.gmail.com",
      SMTP_PORT: 587,
      SMTP_SECURE: false,
      SMTP_USER: "sender@gmail.com",
      SMTP_PASS: "app-password",
    });
  });

  it("accepts the deployment aliases used by Compose", () => {
    const config = parseNotificationConfig(
      {
        ...base,
        NOTIFICATION_SVC_PORT: "4100",
        HEALTH_HOST: "0.0.0.0",
        CORE_INTERNAL_URL: "http://core-api:4001",
        NOTIFICATION_SIGNER_FILE: "keys/signer.json",
      },
      root,
    );
    expect(config.NOTIFICATION_PORT).toBe(4100);
    expect(config.NOTIFICATION_HOST).toBe("0.0.0.0");
    expect(config.INTERNAL_API_URL).toBe("http://core-api:4001");
    expect(config.signerMetadataFile).toBe(resolve(root, "keys/signer.json"));
  });

  it("finds the workspace root from inside the repository when none is given", () => {
    const config = parseNotificationConfig(base);
    expect(config.root).toMatch(/swiftdrop$/i);
    expect(config.signerMetadataFile.startsWith(config.root)).toBe(true);
  });

  it("refuses to start outside the SwiftDrop workspace", () => {
    const original = process.cwd();
    const elsewhere = mkdtempSync(join(tmpdir(), "swiftdrop-outside-"));
    try {
      process.chdir(elsewhere);
      expect(() => parseNotificationConfig(base)).toThrow(
        /inside the SwiftDrop workspace/,
      );
    } finally {
      process.chdir(original);
      rmSync(elsewhere, { recursive: true, force: true });
    }
  });

  it("rejects a missing database URL", () => {
    expect(() => parseNotificationConfig({}, root)).toThrow();
  });

  it("rejects a non-SMTP mail URL", () => {
    expect(() =>
      parseNotificationConfig({ ...base, SMTP_URL: "http://mail.test" }, root),
    ).toThrow(/smtp/i);
  });

  it("refuses the default RabbitMQ guest credential in production", () => {
    expect(() =>
      parseNotificationConfig({ ...base, NODE_ENV: "production" }, root),
    ).toThrow(/dedicated RabbitMQ credential/);
    expect(() =>
      parseNotificationConfig(
        {
          ...base,
          NODE_ENV: "production",
          RABBITMQ_URL: "amqp://svc:secret@rabbit:5672",
          SMTP_HOST: "smtp.gmail.com",
          SMTP_PORT: "587",
          SMTP_SECURE: "false",
          SMTP_USER: "sender@gmail.com",
          SMTP_PASS: "app-password",
        },
        root,
      ),
    ).not.toThrow();
  });

  it("requires split SMTP credentials in production", () => {
    expect(() =>
      parseNotificationConfig(
        {
          ...base,
          NODE_ENV: "production",
          RABBITMQ_URL: "amqp://svc:secret@rabbit:5672",
        },
        root,
      ),
    ).toThrow(/Production requires SMTP_HOST, SMTP_USER, and SMTP_PASS/);
  });
});
