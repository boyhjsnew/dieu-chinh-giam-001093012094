import {
  createCipheriv,
  createDecipheriv,
  randomBytes,
  createHash,
} from "node:crypto";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { validTaxCode } from "./invoices.mjs";
export const COOKIE = "minvoice_adjustment_session";
export const DATA_DIR =
  process.env.DATA_DIR ||
  (process.env.VERCEL === "1"
    ? "/tmp/minvoice-adjustment"
    : path.join(process.cwd(), ".data"));
export function tenantHost(taxCode) {
  if (!/^(?:\d{12}|\d{10}(?:-\d{3})?)$/.test(taxCode) || !validTaxCode(taxCode))
    throw new Error(
      "Mã số thuế đăng nhập không hợp lệ. Dùng MST 10 số, mã chi nhánh dạng 10 số-3 số hoặc số định danh 12 số.",
    );
  return `https://${taxCode}.minvoice.app`;
}
export function ownerKey(session) {
  return createHash("sha256")
    .update(
      JSON.stringify([session.taxCode, session.username, session.unit || "VP"]),
    )
    .digest("hex");
}
export function tenantKey(session) {
  return createHash("sha256").update(session.taxCode).digest("hex");
}
export async function sessionSecret() {
  if (process.env.SESSION_SECRET) {
    if (process.env.SESSION_SECRET.length < 32)
      throw new Error("SESSION_SECRET cần ít nhất 32 ký tự.");
    return createHash("sha256").update(process.env.SESSION_SECRET).digest();
  }
  if (process.env.NODE_ENV === "production") {
    if (typeof __MINVOICE_BUILD_KEY__ === "undefined")
      throw new Error("Không tìm thấy khóa phiên. Hãy chạy npm run build.");
    return Buffer.from(__MINVOICE_BUILD_KEY__, "hex");
  }
  await mkdir(DATA_DIR, { recursive: true, mode: 0o700 });
  const file = path.join(DATA_DIR, "session.key");
  try {
    return await readFile(file);
  } catch (e) {
    if (e.code !== "ENOENT") throw e;
    try {
      const key = randomBytes(32);
      await writeFile(file, key, { flag: "wx", mode: 0o600 });
      return key;
    } catch (e) {
      if (e.code === "EEXIST") return readFile(file);
      throw e;
    }
  }
}
export function sealSession(session, key) {
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", key, iv);
  const encrypted = Buffer.concat([
    cipher.update(JSON.stringify(session), "utf8"),
    cipher.final(),
  ]);
  return Buffer.concat([iv, cipher.getAuthTag(), encrypted]).toString(
    "base64url",
  );
}
export function openSession(value, key) {
  try {
    const b = Buffer.from(value, "base64url");
    const decipher = createDecipheriv("aes-256-gcm", key, b.subarray(0, 12));
    decipher.setAuthTag(b.subarray(12, 28));
    const session = JSON.parse(
      Buffer.concat([
        decipher.update(b.subarray(28)),
        decipher.final(),
      ]).toString(),
    );
    if (
      !session.token ||
      !session.username ||
      !session.expires ||
      session.expires <= Date.now()
    )
      return null;
    tenantHost(session.taxCode);
    return session;
  } catch {
    return null;
  }
}
