import { tenantHost } from "./auth.mjs";
const MAX_RESPONSE = 1024 * 1024;
export async function limitedText(response) {
  const reader = response.body?.getReader();
  if (!reader) return "";
  let bytes = 0;
  const chunks = [];
  try {
    for (;;) {
      const { value, done } = await reader.read();
      if (done) break;
      bytes += value.byteLength;
      if (bytes > MAX_RESPONSE)
        throw new Error("Phản hồi máy chủ vượt giới hạn.");
      chunks.push(Buffer.from(value));
    }
  } finally {
    await reader.cancel().catch(() => {});
  }
  return Buffer.concat(chunks).toString("utf8");
}
function messageOf(data) {
  const message =
    data?.message ?? data?.error_description ?? data?.error ?? data?.Message;
  return typeof message === "string"
    ? message
    : message
      ? JSON.stringify(message)
      : "";
}
export function classifyResponse(http, text) {
  let data;
  try {
    data = JSON.parse(text);
  } catch {}
  const code = data?.code == null ? "" : String(data.code);
  const message = messageOf(data).slice(0, 4000);
  if (
    http === 408 ||
    http >= 500 ||
    !data ||
    typeof data !== "object" ||
    Array.isArray(data)
  )
    return {
      status: "unknown",
      code: code || String(http),
      message:
        message ||
        `HTTP ${http}: chưa xác định kết quả. Vui lòng đối chiếu trên phần mềm hóa đơn, không gửi lại tự động.`,
    };
  if (http >= 400)
    return {
      status: "failed",
      code: String(http),
      message: message || `HTTP ${http}: yêu cầu bị từ chối.`,
      sessionExpired: http === 401 || http === 403,
    };
  if (!code)
    return {
      status: "unknown",
      code: "",
      message:
        message ||
        "Phản hồi không có mã kết quả. Cần kiểm tra trên phần mềm hóa đơn.",
    };
  if (code === "00")
    return {
      status: "success",
      code,
      message: message || "Tạo hóa đơn điều chỉnh thành công.",
      invoiceId: String(
        data?.data?.inv_InvoiceAuth_id ??
          data?.data?.inv_invoiceAuth_id ??
          data?.inv_InvoiceAuth_id ??
          "",
      ),
    };
  return {
    status: "failed",
    code,
    message: message || "API từ chối tạo hóa đơn điều chỉnh.",
  };
}
export async function loginAccount(input, fetcher = fetch) {
  const taxCode = String(input.taxCode ?? "").trim();
  const username = String(input.username ?? "").trim();
  const password = input.password;
  const unit = String(input.ma_dvcs || "VP").trim();
  if (
    !username ||
    username.length > 128 ||
    typeof password !== "string" ||
    !password ||
    password.length > 512 ||
    !unit ||
    unit.length > 32
  )
    throw new Error("Vui lòng nhập đầy đủ thông tin đăng nhập hợp lệ.");
  const url = tenantHost(taxCode) + "/api/Account/Login";
  let response;
  try {
    response = await fetcher(url, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ taxCode, username, password, ma_dvcs: unit }),
      redirect: "error",
      cache: "no-store",
      signal: AbortSignal.timeout(25000),
    });
  } catch {
    throw new Error(
      "Không kết nối được máy chủ hóa đơn .minvoice.app. Vui lòng kiểm tra MST và thử lại.",
    );
  }
  let data;
  try {
    data = JSON.parse(await limitedText(response));
  } catch {
    throw new Error("Máy chủ đăng nhập không trả về JSON hợp lệ.");
  }
  const candidate =
    data?.token ??
    data?.access_token ??
    data?.data?.token ??
    data?.data?.access_token ??
    data?.Token;
  if (!response.ok || typeof candidate !== "string" || !candidate.trim())
    throw new Error(
      messageOf(data).replaceAll(password, "[ẩn]").slice(0, 1000) ||
        "Đăng nhập không thành công. Kiểm tra MST, tài khoản, mật khẩu và đơn vị.",
    );
  const token = candidate.replace(/^(Bear|Bearer)\s+/i, "").trim();
  if (/[\r\n]/.test(token) || token.length > 2400)
    throw new Error("Token đăng nhập không đúng định dạng.");
  return {
    taxCode,
    username,
    unit,
    token,
    expires: Date.now() + 8 * 60 * 60 * 1000,
  };
}
export async function submitInvoice(session, payload, fetcher = fetch) {
  try {
    const response = await fetcher(
      tenantHost(session.taxCode) + "/api/InvoiceApi78/DieuChinh",
      {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bear ${session.token}`,
        },
        body: JSON.stringify(payload),
        redirect: "error",
        cache: "no-store",
        signal: AbortSignal.timeout(30000),
      },
    );
    const result = classifyResponse(
      response.status,
      await limitedText(response),
    );
    return {
      ...result,
      message: result.message.replaceAll(session.token, "[ẩn]"),
    };
  } catch {
    return {
      status: "unknown",
      code: "NETWORK",
      message:
        "Mất kết nối hoặc hết thời gian chờ. API có thể đã nhận yêu cầu; cần đối chiếu kết quả trên phần mềm hóa đơn trước khi xử lý tiếp.",
    };
  }
}
