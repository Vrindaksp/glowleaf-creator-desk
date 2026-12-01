// Small crypto helpers: encrypt OAuth tokens at rest, sign OAuth state.

import { createCipheriv, createDecipheriv, createHmac, randomBytes, scryptSync, timingSafeEqual } from "node:crypto";
import { config } from "./config";

let cachedKey: { secret: string; key: Buffer } | null = null;

function key(): Buffer {
  const secret = config.appSecret;
  if (!secret) throw new Error("APP_SECRET is not set. Add a long random string as APP_SECRET (used to encrypt the Gmail token and sign OAuth state).");
  if (!cachedKey || cachedKey.secret !== secret) {
    cachedKey = { secret, key: scryptSync(secret, "glowleaf-token-key-v1", 32) };
  }
  return cachedKey.key;
}

export function encrypt(plain: string): string {
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", key(), iv);
  const enc = Buffer.concat([cipher.update(plain, "utf8"), cipher.final()]);
  const tag = cipher.getAuthTag();
  return ["v1", iv.toString("base64"), tag.toString("base64"), enc.toString("base64")].join(":");
}

export function decrypt(payload: string): string {
  const [v, iv, tag, data] = payload.split(":");
  if (v !== "v1" || !iv || !tag || !data) throw new Error("Unrecognised encrypted value");
  const decipher = createDecipheriv("aes-256-gcm", key(), Buffer.from(iv, "base64"));
  decipher.setAuthTag(Buffer.from(tag, "base64"));
  return Buffer.concat([decipher.update(Buffer.from(data, "base64")), decipher.final()]).toString("utf8");
}

export function sign(value: string): string {
  return createHmac("sha256", key()).update(value).digest("base64url");
}

export function verifySignature(value: string, signature: string): boolean {
  const expected = Buffer.from(sign(value));
  const given = Buffer.from(signature);
  return expected.length === given.length && timingSafeEqual(expected, given);
}

export function randomToken(bytes = 24): string {
  return randomBytes(bytes).toString("base64url");
}
