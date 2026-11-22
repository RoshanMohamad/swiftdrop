import {
  afterAll,
  afterEach,
  beforeAll,
  describe,
  expect,
  it,
  jest,
} from "@jest/globals";
import { generateKeyPairSync } from "node:crypto";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import {
  HttpContactLookup,
  LookupError,
  ServiceJwtContactLookupClient,
} from "../src/lookup.js";

const eventId = "11111111-1111-4111-8111-111111111111";
const parcelId = "22222222-2222-4222-8222-222222222222";
const contact = {
  eventId,
  parcelId,
  trackingNumber: "SD-TEST1234-5",
  customerEmail: "customer@example.test",
  recipientName: "Test Recipient",
  recipientPhone: "+94771234567",
};
const event = {
  eventId,
  type: "parcel.status.changed",
  version: 1,
  occurredAt: new Date().toISOString(),
  sequence: 2,
  data: {
    parcelId,
    trackingNo: "SD-TEST1234-5",
    from: "CREATED",
    to: "PICKED_UP",
  },
} as never;

let directory: string;
let signerFile: string;
const realFetch = globalThis.fetch;

beforeAll(async () => {
  directory = await mkdtemp(join(tmpdir(), "swiftdrop-lookup-"));
  const { privateKey } = generateKeyPairSync("rsa", {
    modulusLength: 3072,
    privateKeyEncoding: { type: "pkcs8", format: "pem" },
    publicKeyEncoding: { type: "spki", format: "pem" },
  });
  await writeFile(join(directory, "key.pem"), privateKey);
  signerFile = join(directory, "signer.json");
  await writeFile(
    signerFile,
    JSON.stringify({
      serviceId: "notification-svc",
      serviceKind: "notification",
      issuer: "http://core-api.test",
      audience: "swiftdrop-notification-worker",
      scope: "notifications:lookup",
      keyId: "kid-1",
      privateKeyFile: join(directory, "key.pem"),
    }),
  );
}, 60_000);
afterAll(async () => rm(directory, { recursive: true, force: true }));
afterEach(() => {
  globalThis.fetch = realFetch;
});

function respond(status: number, body: unknown) {
  const fetcher = jest.fn(
    async (_url: unknown, _init?: unknown) =>
      new Response(typeof body === "string" ? body : JSON.stringify(body), {
        status,
      }),
  );
  globalThis.fetch = fetcher as unknown as typeof fetch;
  return fetcher;
}

describe("HttpContactLookup", () => {
  const lookup = () =>
    new HttpContactLookup({ baseUrl: "http://core.test/", signerFile });

  it("sends a signed bearer token bound to the event and returns the contact", async () => {
    const fetcher = respond(200, contact);
    await expect(lookup().fetch(eventId, parcelId)).resolves.toEqual(contact);

    const [url, init] = fetcher.mock.calls[0] as [
      string,
      { headers: { Authorization: string } },
    ];
    expect(url).toBe(
      `http://core.test/internal/v1/notifications/events/${eventId}`,
    );
    const token = init.headers.Authorization.replace("Bearer ", "");
    const claims = JSON.parse(
      Buffer.from(token.split(".")[1]!, "base64url").toString(),
    ) as Record<string, number | string>;
    expect(claims).toMatchObject({
      eventId,
      parcelId,
      sub: "notification-svc",
    });
    expect(Number(claims.exp) - Number(claims.iat)).toBe(300);
  });

  it("reports a 404 as not_found so the event is not retried", async () => {
    respond(404, {});
    await expect(lookup().fetch(eventId, parcelId)).rejects.toMatchObject({
      kind: "not_found",
    });
  });

  it("treats other HTTP failures, bad bodies and network errors as transient", async () => {
    respond(503, {});
    await expect(lookup().fetch(eventId, parcelId)).rejects.toMatchObject({
      kind: "transient",
    });
    respond(200, "not json");
    await expect(lookup().fetch(eventId, parcelId)).rejects.toThrow(
      /invalid body/,
    );
    respond(200, { ...contact, extra: "field" });
    await expect(lookup().fetch(eventId, parcelId)).rejects.toBeInstanceOf(
      LookupError,
    );
    globalThis.fetch = jest.fn(async () => {
      throw new Error("ECONNREFUSED");
    }) as unknown as typeof fetch;
    await expect(lookup().fetch(eventId, parcelId)).rejects.toThrow(
      /unavailable/,
    );
  });
});

describe("ServiceJwtContactLookupClient", () => {
  const client = () =>
    new ServiceJwtContactLookupClient("http://core.test", signerFile);

  it("looks up the contact with a service token", async () => {
    const fetcher = respond(200, contact);
    await expect(client().lookup(event)).resolves.toEqual(contact);
    const [, init] = fetcher.mock.calls[0] as [
      string,
      { headers: { authorization: string } },
    ];
    expect(init.headers.authorization).toMatch(
      /^Bearer [\w-]+\.[\w-]+\.[\w-]+$/,
    );
  });

  it("throws on a non-2xx response without leaking the body", async () => {
    respond(500, { detail: "secret internals" });
    await expect(client().lookup(event)).rejects.toThrow(
      "Notification lookup failed with HTTP 500.",
    );
  });

  it("rejects signer metadata for a different service", async () => {
    const other = join(directory, "other.json");
    await writeFile(other, JSON.stringify({ serviceId: "webhook-svc" }));
    await expect(
      new ServiceJwtContactLookupClient("http://core.test", other).lookup(
        event,
      ),
    ).rejects.toThrow();
  });
});
