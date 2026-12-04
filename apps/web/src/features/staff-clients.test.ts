import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  api: { GET: vi.fn(), POST: vi.fn(), PATCH: vi.fn() },
  bearer: vi.fn(),
  csrf: vi.fn(),
  refreshSession: vi.fn(),
}));

vi.mock("./auth/client.js", () => {
  class ApiError extends Error {
    constructor(
      public problem: { status: number; detail: string; code: string },
    ) {
      super(problem.detail);
    }
  }
  return {
    ApiError,
    api: mocks.api,
    bearer: mocks.bearer,
    csrf: mocks.csrf,
    refreshSession: mocks.refreshSession,
    // The real helper unwraps openapi-fetch results; this keeps the same contract.
    checked: (result: { data?: unknown; error?: unknown }) => {
      if (result.error) throw new Error("api error");
      return result.data;
    },
  };
});

// tracking/client.ts builds its own openapi-fetch client at import time; point it at the mock.
vi.mock("openapi-fetch", () => ({ default: () => mocks.api }));

import {
  getCourierJobs,
  setDuty,
  updateJobStatus,
  uploadProof,
} from "./courier/client.js";
import {
  assignParcel,
  listCouriers,
  listDispatchParcels,
  updateCourierProfile,
} from "./dispatcher/client.js";
import {
  getWebhookDelivery,
  listWebhookDeliveries,
  replayWebhookDelivery,
} from "./webhook-admin/client.js";
import { cancelParcel, updateParcelStatus } from "./tracking/client.js";

const id = "11111111-1111-4111-8111-111111111111";
const courier = {
  userId: 3,
  fullName: "Demo courier",
  onDuty: true,
  capacity: 10,
  workload: 2,
  hasProfile: true,
};
const auth = { Authorization: "Bearer access-1" };
const withCsrf = { ...auth, "X-CSRF-Token": "csrf-1" };

beforeEach(() => {
  vi.resetAllMocks();
  mocks.bearer.mockResolvedValue({ accessToken: "access-1" });
  mocks.csrf.mockResolvedValue({ csrfToken: "csrf-1" });
  mocks.refreshSession.mockResolvedValue({ accessToken: "access-1" });
});
afterEach(() => vi.unstubAllGlobals());

describe("courier client", () => {
  it("loads today's jobs with the caller's bearer token", async () => {
    mocks.api.GET.mockResolvedValue({ data: { items: [], profile: courier } });
    await expect(getCourierJobs()).resolves.toEqual({
      items: [],
      profile: courier,
    });
    expect(mocks.api.GET).toHaveBeenCalledWith("/api/v1/courier/jobs", {
      headers: auth,
    });
  });

  it("sends a status update with the idempotency key, bearer and CSRF token", async () => {
    mocks.api.PATCH.mockResolvedValue({
      data: {
        status: "PICKED_UP",
        version: 3,
        attemptCount: 0,
        replayed: false,
      },
    });
    const body = { to: "PICKED_UP", town: "Colombo", version: 2 } as const;
    const result = await updateJobStatus(id, "op-key-0001", body);

    expect(result.status).toBe("PICKED_UP");
    expect(mocks.api.PATCH).toHaveBeenCalledWith(
      "/api/v1/courier/jobs/{id}/status",
      {
        params: { path: { id }, header: { "Idempotency-Key": "op-key-0001" } },
        body,
        headers: withCsrf,
      },
    );
  });

  it("rejects a server reply that breaks the contract", async () => {
    mocks.api.PATCH.mockResolvedValue({ data: { status: "TELEPORTED" } });
    await expect(
      updateJobStatus(id, "op-key-0001", {
        to: "PICKED_UP",
        town: "Colombo",
        version: 2,
      }),
    ).rejects.toThrow();
  });

  it("toggles duty", async () => {
    mocks.api.PATCH.mockResolvedValue({ data: { ...courier, onDuty: false } });
    await expect(setDuty(false)).resolves.toMatchObject({ onDuty: false });
    expect(mocks.api.PATCH).toHaveBeenCalledWith("/api/v1/courier/duty", {
      body: { onDuty: false },
      headers: withCsrf,
    });
  });

  describe("uploadProof", () => {
    const photo = new Blob(["x"], { type: "image/jpeg" });
    const key = `proofs/${id}/22222222-2222-4222-8222-222222222222.jpg`;

    it("posts the raw photo with the bearer token and returns the object key", async () => {
      const fetcher = vi.fn(
        async () => new Response(JSON.stringify({ proofObjectKey: key })),
      );
      vi.stubGlobal("fetch", fetcher);
      await expect(uploadProof(id, photo)).resolves.toBe(key);
      const [url, init] = fetcher.mock.calls[0] as unknown as [
        string,
        RequestInit,
      ];
      expect(url).toBe(`/api/v1/courier/jobs/${id}/proof`);
      expect(init.method).toBe("POST");
      expect(init.headers).toMatchObject({
        ...auth,
        "Content-Type": "image/jpeg",
      });
    });

    it("turns a rejected upload into an ApiError carrying the server's reason", async () => {
      vi.stubGlobal(
        "fetch",
        vi.fn(
          async () =>
            new Response(
              JSON.stringify({ detail: "Too large.", code: "TOO_BIG" }),
              {
                status: 413,
              },
            ),
        ),
      );
      await expect(uploadProof(id, photo)).rejects.toMatchObject({
        problem: { status: 413, detail: "Too large.", code: "TOO_BIG" },
      });
    });

    it("falls back to a generic message when the error body is not JSON", async () => {
      vi.stubGlobal(
        "fetch",
        vi.fn(async () => new Response("oops", { status: 500 })),
      );
      await expect(uploadProof(id, photo)).rejects.toMatchObject({
        problem: {
          status: 500,
          detail: "The photo could not be uploaded.",
          code: "REQUEST_FAILED",
        },
      });
    });
  });
});

describe("dispatcher client", () => {
  it("lists the queue with filters and the bearer token", async () => {
    mocks.api.GET.mockResolvedValue({ data: { items: [], nextCursor: null } });
    await listDispatchParcels({ state: "unassigned", zoneId: 1 });
    expect(mocks.api.GET).toHaveBeenCalledWith("/api/v1/dispatch/parcels", {
      params: { query: { state: "unassigned", zoneId: 1, limit: 25 } },
      headers: auth,
    });
  });

  it("lists couriers and returns the items", async () => {
    mocks.api.GET.mockResolvedValue({ data: { items: [courier] } });
    await expect(listCouriers()).resolves.toEqual([courier]);
  });

  it("assigns with the version for optimistic locking and a CSRF token", async () => {
    mocks.api.POST.mockResolvedValue({
      data: { parcelId: id, courierId: 3, version: 2, changed: true },
    });
    await expect(assignParcel(id, 3, 1)).resolves.toMatchObject({
      changed: true,
    });
    expect(mocks.api.POST).toHaveBeenCalledWith(
      "/api/v1/dispatch/parcels/{id}/assign",
      {
        params: { path: { id } },
        body: { courierId: 3, version: 1 },
        headers: withCsrf,
      },
    );
  });

  it("surfaces an assignment conflict instead of retrying", async () => {
    mocks.api.POST.mockResolvedValue({ error: { status: 409 } });
    await expect(assignParcel(id, 3, 1)).rejects.toThrow();
    expect(mocks.api.POST).toHaveBeenCalledTimes(1);
  });

  it("updates a courier profile", async () => {
    mocks.api.PATCH.mockResolvedValue({ data: { ...courier, capacity: 5 } });
    await expect(
      updateCourierProfile(3, { capacity: 5 }),
    ).resolves.toMatchObject({ capacity: 5 });
    expect(mocks.api.PATCH).toHaveBeenCalledWith(
      "/api/v1/dispatch/couriers/{courierId}",
      {
        params: { path: { courierId: 3 } },
        body: { capacity: 5 },
        headers: withCsrf,
      },
    );
  });
});

describe("webhook admin client", () => {
  it("lists deliveries with the caller's filters", async () => {
    mocks.api.GET.mockResolvedValue({ data: { items: [], nextCursor: null } });
    await expect(listWebhookDeliveries({ status: "FAILED" })).resolves.toEqual({
      items: [],
      nextCursor: null,
    });
    expect(mocks.api.GET).toHaveBeenCalledWith(
      "/api/v1/admin/webhook-deliveries",
      { params: { query: { status: "FAILED" } }, headers: auth },
    );
  });

  it("requests one delivery by id", async () => {
    mocks.api.GET.mockResolvedValue({ data: { invalid: true } });
    await expect(getWebhookDelivery(id)).rejects.toThrow();
    expect(mocks.api.GET).toHaveBeenCalledWith(
      "/api/v1/admin/webhook-deliveries/{id}",
      { params: { path: { id } }, headers: auth },
    );
  });

  it("replays with a validated audit reason and a CSRF token", async () => {
    mocks.api.POST.mockResolvedValue({
      data: { deliveryId: id, runNumber: 2, status: "PENDING" },
    });
    await expect(
      replayWebhookDelivery(id, "  Merchant fixed endpoint  "),
    ).resolves.toMatchObject({ runNumber: 2 });
    expect(mocks.api.POST).toHaveBeenCalledWith(
      "/api/v1/admin/webhook-deliveries/{id}/replay",
      {
        params: { path: { id } },
        body: { reason: "Merchant fixed endpoint" },
        headers: withCsrf,
      },
    );
  });

  it("refuses to replay without a meaningful reason, before calling the server", async () => {
    await expect(replayWebhookDelivery(id, "x")).rejects.toThrow();
    expect(mocks.api.POST).not.toHaveBeenCalled();
  });
});

describe("tracking lifecycle client", () => {
  const withCsrfReply = () =>
    mocks.api.GET.mockResolvedValue({ data: { csrfToken: "csrf-1" } });

  it("changes a parcel's status with a fresh token and CSRF header", async () => {
    withCsrfReply();
    mocks.api.PATCH.mockResolvedValue({
      data: { status: "IN_TRANSIT", version: 4, attemptCount: 0 },
    });
    const body = { to: "IN_TRANSIT", version: 3 } as never;

    await expect(updateParcelStatus(id, body)).resolves.toMatchObject({
      status: "IN_TRANSIT",
    });
    expect(mocks.refreshSession).toHaveBeenCalled();
    expect(mocks.api.PATCH).toHaveBeenCalledWith(
      "/api/v1/parcels/{id}/status",
      {
        params: { path: { id } },
        body,
        headers: withCsrf,
      },
    );
  });

  it("cancels a parcel with its version", async () => {
    withCsrfReply();
    mocks.api.POST.mockResolvedValue({
      data: { status: "CANCELLED", version: 5 },
    });
    await expect(cancelParcel(id, 4)).resolves.toEqual({
      status: "CANCELLED",
      version: 5,
    });
    expect(mocks.api.POST).toHaveBeenCalledWith("/api/v1/parcels/{id}/cancel", {
      params: { path: { id } },
      body: { version: 4 },
      headers: withCsrf,
    });
  });

  it("does not send the change when the CSRF token cannot be obtained", async () => {
    mocks.api.GET.mockResolvedValue({ error: { status: 500 } });
    await expect(cancelParcel(id, 4)).rejects.toThrow();
    expect(mocks.api.POST).not.toHaveBeenCalled();
  });
});
