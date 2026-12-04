import { describe, expect, it, jest } from "@jest/globals";
import {
  MockSmsSender,
  SmtpEmailSender,
  createChannelSender,
} from "../src/senders.js";
import type { Message } from "../src/templates.js";

const sms = {
  channel: "SMS",
  to: "+94771234567",
  subject: "s",
  text: "Parcel update",
  templateId: "status_update",
} as unknown as Message;

describe("MockSmsSender", () => {
  it("records a template message and logs only the masked number and length", async () => {
    const info = jest.fn();
    const sender = new MockSmsSender({ info } as never);
    const result = await sender.send(sms);

    expect(result.providerMessageId).toBe("mock-sms-1");
    expect(sender.sent).toEqual([sms]);
    const logged = JSON.stringify(info.mock.calls);
    expect(logged).not.toContain("+94771234567");
    expect(logged).not.toContain("Parcel update");
    expect(logged).toContain(String("Parcel update".length));
  });

  it("accepts a notification-shaped message and never logs the raw number", async () => {
    const info = jest.fn();
    const sender = new MockSmsSender({ info } as never);
    const result = await sender.send({
      recipient: "+94771234567",
      body: "hello",
      eventId: "11111111-1111-4111-8111-111111111111",
    } as never);

    expect(result.providerMessageId).toBe(
      "mock:11111111-1111-4111-8111-111111111111",
    );
    expect(JSON.stringify(info.mock.calls)).not.toContain("+94771234567");
    expect(sender.sent).toHaveLength(0);
  });
});

describe("SmtpEmailSender", () => {
  const transportOf = (sender: SmtpEmailSender) =>
    (sender as unknown as { transport: { sendMail: unknown } }).transport;

  it("sends a template message with html and returns the provider id", async () => {
    const sender = new SmtpEmailSender("smtp://localhost:1025");
    const sendMail = jest.fn(async (_options: unknown) => ({
      messageId: "m-1",
    }));
    transportOf(sender).sendMail = sendMail;
    const result = await sender.send({
      channel: "EMAIL",
      to: "c@example.test",
      subject: "Hi",
      text: "Body",
      html: "<p>Body</p>",
      templateId: "booking_confirmation",
    } as unknown as Message);

    expect(result).toEqual({ providerMessageId: "m-1" });
    expect(sendMail).toHaveBeenCalledWith(
      expect.objectContaining({
        to: "c@example.test",
        subject: "Hi",
        text: "Body",
        html: "<p>Body</p>",
        headers: undefined,
      }),
    );
  });

  it("maps a notification message and tags it with the event id for tracing", async () => {
    const sender = new SmtpEmailSender("smtp://localhost:1025", "X <x@y.test>");
    const sendMail = jest.fn(async (_options: unknown) => ({
      messageId: "m-2",
    }));
    transportOf(sender).sendMail = sendMail;
    await sender.send({
      recipient: "c@example.test",
      subject: "Subject",
      body: "Text",
      eventId: "evt-1",
    } as never);

    expect(sendMail).toHaveBeenCalledWith(
      expect.objectContaining({
        from: "X <x@y.test>",
        to: "c@example.test",
        text: "Text",
        headers: { "X-SwiftDrop-Event-ID": "evt-1" },
      }),
    );
  });

  it("lets a transport failure propagate so the consumer can retry", async () => {
    const sender = new SmtpEmailSender("smtp://localhost:1025");
    transportOf(sender).sendMail = jest.fn(async () => {
      throw new Error("smtp down");
    });
    await expect(
      sender.send({
        channel: "EMAIL",
        to: "a@b.test",
        subject: "s",
        text: "t",
      } as unknown as Message),
    ).rejects.toThrow("smtp down");
  });
});

describe("createChannelSender", () => {
  it("routes each message to the sender for its channel", async () => {
    const email = { send: jest.fn(async () => ({ providerMessageId: "e" })) };
    const smsSender = {
      send: jest.fn(async () => ({ providerMessageId: "s" })),
    };
    const routed = createChannelSender({ EMAIL: email, SMS: smsSender });

    await routed.send({ ...sms, channel: "EMAIL" } as unknown as Message);
    await routed.send(sms);

    expect(email.send).toHaveBeenCalledTimes(1);
    expect(smsSender.send).toHaveBeenCalledTimes(1);
  });
});
