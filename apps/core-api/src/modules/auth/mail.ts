import nodemailer from "nodemailer";

export type SmtpConnection = {
  host: string;
  port: number;
  secure: boolean;
  auth?: { user: string; pass: string };
};

export function createAuthMailer(
  connection: string | SmtpConnection,
  from = "SwiftDrop <no-reply@swiftdrop.test>",
) {
  const transport = nodemailer.createTransport({
    ...(typeof connection === "string"
      ? { url: connection }
      : connection),
    connectionTimeout: 3000,
    greetingTimeout: 3000,
    socketTimeout: 5000,
  });
  return {
    sendVerification(email: string, url: string) {
      return transport.sendMail({
        from,
        to: email,
        subject: "Verify your SwiftDrop email",
        text: `Confirm your email address: ${url}\n\nThis link expires in 24 hours. If you did not create this account, ignore this message.`,
      });
    },
    sendPasswordReset(email: string, url: string) {
      return transport.sendMail({
        from,
        to: email,
        subject: "Reset your SwiftDrop password",
        text: `Choose a new SwiftDrop password: ${url}

This link expires in 30 minutes and works once. Resetting signs you out everywhere. If you did not ask for this, ignore this message; your password has not changed.`,
      });
    },
    sendInvitation(email: string, url: string) {
      return transport.sendMail({
        from,
        to: email,
        subject: "Your SwiftDrop staff invitation",
        text: `Set your private SwiftDrop password: ${url}\n\nThis invitation expires in 24 hours. If you did not expect it, ignore this message.`,
      });
    },
  };
}

export type AuthMailer = {
  sendVerification(email: string, url: string): Promise<unknown>;
  sendInvitation?(email: string, url: string): Promise<unknown>;
  sendPasswordReset?(email: string, url: string): Promise<unknown>;
};
