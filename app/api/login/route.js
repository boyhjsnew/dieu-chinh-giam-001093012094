import { cookies } from "next/headers";
import { COOKIE, sealSession, sessionSecret } from "../../../lib/auth.mjs";
import { loginAccount } from "../../../lib/upstream.mjs";
import { json, requireOrigin, fail } from "../../../lib/http.mjs";
export const runtime = "nodejs";
const attempts = new Map();
export async function POST(request) {
  try {
    requireOrigin(request);
    if (Number(request.headers.get("content-length")) > 4096)
      return json({ message: "Dữ liệu đăng nhập quá lớn." }, 413);
    const text = await request.text();
    if (text.length > 4096)
      return json({ message: "Dữ liệu đăng nhập quá lớn." }, 413);
    let input;
    try {
      input = JSON.parse(text);
    } catch {
      return json({ message: "Thông tin đăng nhập không hợp lệ." }, 400);
    }
    const key =
      String(input.taxCode) + "|" + String(input.username).toLowerCase();
    const entry = attempts.get(key);
    const now = Date.now();
    if (entry && entry.until > now && entry.count >= 10)
      return json(
        {
          message:
            "Đăng nhập chưa thành công nhiều lần. Vui lòng thử lại sau 15 phút.",
        },
        429,
      );
    attempts.set(key, {
      until: entry?.until > now ? entry.until : now + 900000,
      count: entry?.until > now ? entry.count + 1 : 1,
    });
    if (attempts.size > 10000)
      for (const [k, v] of attempts) if (v.until < now) attempts.delete(k);
    const secret = await sessionSecret();
    let session;
    try {
      session = await loginAccount(input);
    } catch (error) {
      return json({ message: error.message }, 400);
    }
    (await cookies()).set(COOKIE, sealSession(session, secret), {
      httpOnly: true,
      secure: process.env.NODE_ENV === "production",
      sameSite: "strict",
      path: "/",
      maxAge: 8 * 60 * 60,
    });
    attempts.delete(key);
    return json({
      user: {
        taxCode: session.taxCode,
        username: session.username,
        unit: session.unit,
      },
    });
  } catch (e) {
    return fail(e);
  }
}
