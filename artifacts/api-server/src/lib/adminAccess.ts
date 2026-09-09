import { createHmac, timingSafeEqual } from "node:crypto";

const secret = process.env.SESSION_SECRET;
if (!secret) throw new Error("SESSION_SECRET is required");

export function createAdminAccessToken(adminId: number): string {
  const expiresAt = Date.now() + 12 * 60 * 60 * 1000;
  const payload = Buffer.from(`${adminId}:${expiresAt}`).toString("base64url");
  const signature = createHmac("sha256", secret).update(payload).digest("base64url");
  return `${payload}.${signature}`;
}

export function verifyAdminAccessToken(token: string): boolean {
  const [payload, signature] = token.split(".");
  if (!payload || !signature) return false;
  const expected = createHmac("sha256", secret).update(payload).digest("base64url");
  const actualBuffer = Buffer.from(signature);
  const expectedBuffer = Buffer.from(expected);
  if (actualBuffer.length !== expectedBuffer.length || !timingSafeEqual(actualBuffer, expectedBuffer)) return false;
  const decoded = Buffer.from(payload, "base64url").toString("utf8");
  const [adminId, expiresAtRaw] = decoded.split(":");
  const allowedAdmins = `${process.env.ADMIN_IDS ?? ""},${process.env.ADMIN_IDS_SECOND ?? ""}`
    .split(",")
    .map((value) => value.trim())
    .filter(Boolean);
  return Boolean(adminId && allowedAdmins.includes(adminId) && Number(expiresAtRaw) > Date.now());
}