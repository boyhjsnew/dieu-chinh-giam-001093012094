import { cookies } from "next/headers";
import { COOKIE, openSession, sessionSecret } from "./auth.mjs";
export function json(data, status = 200) {
  return Response.json(data, {
    status,
    headers: { "Cache-Control": "no-store" },
  });
}
export function requireOrigin(request) {
  const origin = request.headers.get("origin");
  if (!origin || origin !== new URL(request.url).origin) {
    const e = new Error("Yêu cầu không hợp lệ. Hãy thao tác từ trang công cụ.");
    e.status = 403;
    throw e;
  }
}
export async function requireSession() {
  const cookie = (await cookies()).get(COOKIE)?.value;
  const session = cookie ? openSession(cookie, await sessionSecret()) : null;
  if (!session) {
    const e = new Error("Phiên đăng nhập đã hết hạn. Vui lòng đăng nhập lại.");
    e.status = 401;
    throw e;
  }
  return session;
}
export function fail(error) {
  const known = error.status && error.status < 500;
  return json(
    {
      message: known
        ? error.message
        : "Có lỗi khi xử lý. Vui lòng thử lại hoặc liên hệ hỗ trợ.",
    },
    error.status || 500,
  );
}
export function download(buffer, name) {
  return new Response(new Uint8Array(buffer), {
    headers: {
      "Content-Type":
        "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      "Content-Disposition": `attachment; filename="${name}"`,
      "Cache-Control": "no-store",
      "X-Content-Type-Options": "nosniff",
    },
  });
}
