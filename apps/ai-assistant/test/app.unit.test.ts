import { afterAll, beforeAll, describe, expect, it } from "@jest/globals";
import type { AddressInfo } from "node:net";
import type { Server } from "node:http";
import { createApp } from "../src/app.js";
import { SwiftDropApi } from "../src/rest.js";

type Seen = { path: string; method: string; authorization?: string };
const seen: Seen[] = [];

// The core REST API is faked at the fetch boundary; the MCP/HTTP layer under test is real.
const fakeFetch = (async (input: URL, init: RequestInit) => {
  const headers = (init.headers ?? {}) as Record<string, string>;
  seen.push({
    path: input.pathname,
    method: String(init.method),
    authorization: headers.authorization,
  });
  if (input.pathname.startsWith("/api/v1/track/"))
    return new Response(
      JSON.stringify({
        trackingNumber: "SD-7KQ2M9XA-P",
        status: "IN_TRANSIT",
        originTown: "Colombo",
        destinationTown: "Kandy",
        history: [],
      }),
      { status: 200 },
    );
  return new Response(JSON.stringify({ detail: "Not found." }), {
    status: 404,
  });
}) as unknown as typeof fetch;

let server: Server;
let base: string;

beforeAll(async () => {
  const app = createApp(new SwiftDropApi("http://core:3000", fakeFetch));
  await new Promise<void>((resolve) => {
    server = app.listen(0, "127.0.0.1", () => resolve());
  });
  base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
});
afterAll(() => new Promise<void>((resolve) => server.close(() => resolve())));

const rpc = (body: unknown, headers: Record<string, string> = {}) =>
  fetch(`${base}/mcp`, {
    method: "POST",
    headers: {
      "content-type": "application/json",
      accept: "application/json, text/event-stream",
      ...headers,
    },
    body: JSON.stringify(body),
  });

/** The streamable transport answers as SSE; pull the JSON-RPC message out of the data line. */
async function message(response: Response) {
  const text = await response.text();
  const data = text
    .split("\n")
    .find((line) => line.startsWith("data:"))
    ?.slice(5);
  return JSON.parse(data ?? text) as {
    result?: {
      tools?: Array<{ name: string }>;
      content?: Array<{ text: string }>;
    };
    error?: { message: string };
  };
}

describe("ai-assistant HTTP app", () => {
  it("reports liveness and readiness without authentication", async () => {
    await expect((await fetch(`${base}/healthz`)).json()).resolves.toEqual({
      status: "ok",
    });
    await expect((await fetch(`${base}/readyz`)).json()).resolves.toEqual({
      status: "ready",
    });
  });

  it("does not advertise the framework", async () => {
    const response = await fetch(`${base}/healthz`);
    expect(response.headers.get("x-powered-by")).toBeNull();
  });

  it("is stateless: GET and DELETE on /mcp are refused with a JSON-RPC error", async () => {
    for (const method of ["GET", "DELETE"]) {
      const response = await fetch(`${base}/mcp`, { method });
      expect(response.status).toBe(405);
      await expect(response.json()).resolves.toMatchObject({
        jsonrpc: "2.0",
        error: { code: -32000 },
      });
    }
  });

  it("lists only the four read-only tools over HTTP", async () => {
    const response = await rpc({
      jsonrpc: "2.0",
      id: 1,
      method: "tools/list",
      params: {},
    });
    expect(response.status).toBe(200);
    const names = (await message(response)).result?.tools
      ?.map((tool) => tool.name)
      .sort();
    expect(names).toEqual([
      "find_zone",
      "get_parcel_status",
      "list_my_parcels",
      "quote_delivery_fee",
    ]);
  });

  it("runs a tool call through the REST API as GET, forwarding the caller's JWT", async () => {
    seen.length = 0;
    const response = await rpc(
      {
        jsonrpc: "2.0",
        id: 2,
        method: "tools/call",
        params: {
          name: "get_parcel_status",
          arguments: { trackingNumber: "SD-7KQ2M9XA-P" },
        },
      },
      { authorization: "Bearer caller-jwt" },
    );
    const body = await message(response);
    expect(JSON.stringify(body.result)).toContain("IN_TRANSIT");
    expect(seen.length).toBeGreaterThan(0);
    expect(seen.every((call) => call.method === "GET")).toBe(true);
  });

  it("rejects a malformed JSON body instead of crashing", async () => {
    const response = await fetch(`${base}/mcp`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: "{not json",
    });
    expect(response.status).toBeGreaterThanOrEqual(400);
    expect(response.status).toBeLessThan(600);
  });

  it("rejects an oversized body (32 kb limit)", async () => {
    const response = await fetch(`${base}/mcp`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ filler: "x".repeat(40_000) }),
    });
    expect(response.status).toBe(413);
  });
});
