import crypto from "crypto";
import fs from "fs";
import path from "path";

const BASE32_ALPHABET = "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567";

export function generateTotpSecret(bytes = 20): string {
  const buf = crypto.randomBytes(bytes);
  let bits = 0;
  let value = 0;
  let output = "";
  for (let i = 0; i < buf.length; i++) {
    value = (value << 8) | buf[i];
    bits += 8;
    while (bits >= 5) {
      output += BASE32_ALPHABET[(value >>> (bits - 5)) & 31];
      bits -= 5;
    }
  }
  if (bits > 0) {
    output += BASE32_ALPHABET[(value << (5 - bits)) & 31];
  }
  return output;
}

function decodeBase32(secret: string): Buffer {
  const clean = secret.toUpperCase().replace(/[^A-Z2-7]/g, "");
  let bits = 0;
  let value = 0;
  const out: number[] = [];
  for (let i = 0; i < clean.length; i++) {
    const idx = BASE32_ALPHABET.indexOf(clean[i]);
    if (idx === -1) continue;
    value = (value << 5) | idx;
    bits += 5;
    if (bits >= 8) {
      out.push((value >>> (bits - 8)) & 255);
      bits -= 8;
    }
  }
  return Buffer.from(out);
}

export function generateTotpCode(secret: string, counterOffset = 0): string {
  const key = decodeBase32(secret);
  const counter = Math.floor(Date.now() / 1000 / 30) + counterOffset;
  const msg = Buffer.alloc(8);
  msg.writeBigUInt64BE(BigInt(counter));
  const hmac = crypto.createHmac("sha1", key).update(msg).digest();
  const offset = hmac[hmac.length - 1] & 0x0f;
  const code =
    ((hmac[offset] & 0x7f) << 24) |
    ((hmac[offset + 1] & 0xff) << 16) |
    ((hmac[offset + 2] & 0xff) << 8) |
    (hmac[offset + 3] & 0xff);
  return String(code % 1_000_000).padStart(6, "0");
}

export function verifyTotpCode(secret: string, token: string): boolean {
  const clean = token.replace(/\s+/g, "");
  if (!/^\d{6}$/.test(clean)) return false;
  for (const offset of [-1, 0, 1]) {
    const expected = generateTotpCode(secret, offset);
    if (
      crypto.timingSafeEqual(Buffer.from(clean), Buffer.from(expected))
    ) {
      return true;
    }
  }
  return false;
}

export function buildOtpAuthUri(email: string, secret: string): string {
  const issuer = encodeURIComponent("DeltaV Owner");
  const account = encodeURIComponent(email);
  return `otpauth://totp/${issuer}:${account}?secret=${secret}&issuer=${issuer}&algorithm=SHA1&digits=6&period=30`;
}

export function generateRecoveryCodes(count = 8): {
  plain: string[];
  hashes: string[];
} {
  const plain: string[] = [];
  const hashes: string[] = [];
  for (let i = 0; i < count; i++) {
    const code = `${crypto.randomBytes(2).toString("hex").toUpperCase()}-${crypto
      .randomBytes(2)
      .toString("hex")
      .toUpperCase()}`;
    plain.push(code);
    hashes.push(crypto.createHash("sha256").update(code).digest("hex"));
  }
  return { plain, hashes };
}

export function consumeRecoveryCode(
  code: string,
  hashesJson: string | null | undefined
): { valid: boolean; remainingHashesJson: string } {
  if (!hashesJson) return { valid: false, remainingHashesJson: "[]" };
  const normalized = code.trim().toUpperCase();
  const hash = crypto.createHash("sha256").update(normalized).digest("hex");
  const list = JSON.parse(hashesJson) as string[];
  const idx = list.indexOf(hash);
  if (idx === -1) return { valid: false, remainingHashesJson: hashesJson };
  const next = list.filter((_, i) => i !== idx);
  return { valid: true, remainingHashesJson: JSON.stringify(next) };
}

export function getOwnerBootstrapToken(): string {
  if (process.env.OWNER_BOOTSTRAP_TOKEN?.trim()) {
    return process.env.OWNER_BOOTSTRAP_TOKEN.trim();
  }
  const tokenPath = path.resolve(process.cwd(), ".owner-bootstrap-token");
  if (fs.existsSync(tokenPath)) {
    const existing = fs.readFileSync(tokenPath, "utf8").trim();
    if (existing.length >= 32) {
      return existing;
    }
  }
  const generated = crypto.randomBytes(32).toString("hex");
  fs.writeFileSync(tokenPath, generated, { encoding: "utf8", mode: 0o600 });
  console.log(
    "\n[DeltaV Security] One-time Owner bootstrap token generated in .owner-bootstrap-token\n"
  );
  return generated;
}

export function invalidateOwnerBootstrapToken(): void {
  if (process.env.OWNER_BOOTSTRAP_TOKEN) {
    delete process.env.OWNER_BOOTSTRAP_TOKEN;
  }
  const tokenPath = path.resolve(process.cwd(), ".owner-bootstrap-token");
  if (fs.existsSync(tokenPath)) {
    try {
      const len = fs.statSync(tokenPath).size;
      if (len > 0) {
        fs.writeFileSync(tokenPath, crypto.randomBytes(len).toString("hex").slice(0, len));
      }
      fs.rmSync(tokenPath, { force: true });
    } catch {
      fs.rmSync(tokenPath, { force: true });
    }
  }
}

