"use client";
import { useEffect, useRef, useState } from "react";
import { labels } from "../lib/invoices.mjs";
import { defaultTaxCode } from "../lib/login-tenant.mjs";
const states = {
  pending: ["Chưa gửi", "neutral"],
  sending: ["Đang gửi", "blue"],
  success: ["Thành công", "green"],
  failed: ["Bị từ chối", "red"],
  unknown: ["Cần đối chiếu", "amber"],
};
const money = (n) =>
  new Intl.NumberFormat("vi-VN", { maximumFractionDigits: 2 }).format(n || 0);
const JOB_STORE = "minvoice_adjustment_job";
function accountKey(user) {
  return user
    ? `${user.taxCode}|${String(user.username).toLowerCase()}|${user.unit || "VP"}`
    : "";
}
function readStoredJob(user) {
  try {
    const stored = JSON.parse(sessionStorage.getItem(JOB_STORE) || "null");
    if (
      stored?.job?.id &&
      stored.jobToken &&
      stored.account === accountKey(user)
    )
      return stored;
  } catch {}
  return null;
}
function writeStoredJob(job, jobToken, user) {
  try {
    if (job?.id && jobToken && user)
      sessionStorage.setItem(
        JOB_STORE,
        JSON.stringify({ job, jobToken, account: accountKey(user) }),
      );
    else sessionStorage.removeItem(JOB_STORE);
  } catch {}
}
function Icon({ name, size = 20 }) {
  const paths = {
    file: "M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z M14 2v6h6 M8 13h8 M8 17h5",
    upload: "M12 16V4 M7 9l5-5 5 5 M4 16v4h16v-4",
    download: "M12 3v12 M7 10l5 5 5-5 M4 17v4h16v-4",
    shield: "M12 2l8 4v6c0 5-8 10-8 10S4 17 4 12V6z M8 12l3 3 5-6",
    arrow: "M5 12h14 M13 6l6 6-6 6",
    check: "M5 12l4 4L19 6",
    logout: "M9 4H4v16h5 M10 12h11 M16 7l5 5-5 5",
    clock: "M12 8v5l3 2 M22 12a10 10 0 1 1-20 0 10 10 0 0 1 20 0",
    alert: "M12 3L2 21h20z M12 9v5 M12 17v1",
    grid: "M3 3h7v7H3z M14 3h7v7h-7z M3 14h7v7H3z M14 14h7v7h-7z",
  };
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.7"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d={paths[name] || paths.file} />
    </svg>
  );
}
function Badge({ status }) {
  const [text, tone] = states[status] || states.unknown;
  return (
    <span className={`badge ${tone}`}>
      <i />
      {text}
    </span>
  );
}
async function api(url, options) {
  const response = await fetch(url, { cache: "no-store", ...options });
  let body;
  try {
    body = await response.json();
  } catch {
    throw new Error(
      "Kết nối gián đoạn. Tải lại trang để kiểm tra kết quả đã lưu trước khi tiếp tục.",
    );
  }
  if (!response.ok) {
    const error = new Error(body.message || "Không thể xử lý yêu cầu.");
    error.status = response.status;
    error.validation = body.validation;
    throw error;
  }
  return body;
}
export default function AdjustmentTool() {
  const [user, setUser] = useState(null),
    [loading, setLoading] = useState(true),
    [busy, setBusy] = useState(false),
    [error, setError] = useState(""),
    [notice, setNotice] = useState("");
  const [credentials, setCredentials] = useState({
    taxCode: defaultTaxCode,
    username: "",
    password: "",
    ma_dvcs: "VP",
  });
  const [file, setFile] = useState(null),
    [validation, setValidation] = useState(null),
    [job, setJob] = useState(null),
    [jobToken, setJobToken] = useState(""),
    [running, setRunning] = useState(false),
    [confirmed, setConfirmed] = useState(false);
  const [query, setQuery] = useState(""),
    [filter, setFilter] = useState("all"),
    [page, setPage] = useState(0),
    [drag, setDrag] = useState(false);
  const fileInput = useRef(null),
    stop = useRef(false),
    runGuard = useRef(false);
  useEffect(() => {
    let active = true;
    (async () => {
      try {
        const session = await api("/api/session");
        if (!active) return;
        setUser(session.user);
        try {
          const latest = await api("/api/jobs/latest");
          const stored = readStoredJob(session.user);
          const restored =
            stored ||
            (latest.job
              ? { job: latest.job, jobToken: latest.jobToken }
              : null);
          if (active && restored?.job) {
            setJob(restored.job);
            setJobToken(restored.jobToken || "");
            writeStoredJob(restored.job, restored.jobToken, session.user);
            setNotice(
              "Đã khôi phục lượt xử lý gần nhất của tài khoản. Kiểm tra kết quả trước khi tiếp tục.",
            );
          }
        } catch (e) {
          if (active) setError(e.message);
        }
      } catch (e) {
        if (active && e.status !== 401) setError(e.message);
      } finally {
        if (active) setLoading(false);
      }
    })();
    return () => {
      active = false;
    };
  }, []);
  useEffect(() => {
    const onLeave = (e) => {
      if (runGuard.current) {
        e.preventDefault();
        e.returnValue = "";
      }
    };
    window.addEventListener("beforeunload", onLeave);
    return () => window.removeEventListener("beforeunload", onLeave);
  }, []);
  function handleError(e) {
    setError(e.message);
    if (e.status === 401) {
      stop.current = true;
      setUser(null);
      setJob(null);
      setJobToken("");
      writeStoredJob(null, "");
      setValidation(null);
      setFile(null);
      setConfirmed(false);
    }
  }
  async function login(e) {
    e.preventDefault();
    setBusy(true);
    setError("");
    try {
      const result = await api("/api/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(credentials),
      });
      setCredentials((c) => ({ ...c, password: "" }));
      setUser(result.user);
      const latest = await api("/api/jobs/latest");
      const stored = readStoredJob(result.user);
      const restored =
        stored ||
        (latest.job ? { job: latest.job, jobToken: latest.jobToken } : null);
      setJob(restored?.job || null);
      setJobToken(restored?.jobToken || "");
      writeStoredJob(restored?.job, restored?.jobToken, result.user);
      if (restored?.job) setNotice("Đã khôi phục lượt xử lý gần nhất.");
    } catch (e) {
      handleError(e);
    } finally {
      setBusy(false);
    }
  }
  async function logout() {
    if (running) return;
    setBusy(true);
    try {
      await api("/api/logout", { method: "POST" });
      setUser(null);
      setJob(null);
      setJobToken("");
      writeStoredJob(null, "");
      setFile(null);
      setValidation(null);
      setConfirmed(false);
      setNotice("");
      setError("");
    } catch (e) {
      handleError(e);
    } finally {
      setBusy(false);
    }
  }
  async function chooseFile(next) {
    if (!next || running || busy) return;
    setError("");
    setNotice("");
    setConfirmed(false);
    setJob(null);
    setJobToken("");
    writeStoredJob(null, "");
    setValidation(null);
    setFile(null);
    if (!next.name.toLowerCase().endsWith(".xlsx")) {
      setError("Vui lòng chọn file Excel có đuôi .xlsx.");
      return;
    }
    if (next.size > 10 * 1024 * 1024) {
      setError("Dung lượng file tối đa 10 MB.");
      return;
    }
    setFile(next);
    setPage(0);
    setQuery("");
    setFilter("all");
    setBusy(true);
    const form = new FormData();
    form.append("file", next);
    try {
      const r = await api("/api/prepare", { method: "POST", body: form });
      setJob(r.job);
      setJobToken(r.jobToken || "");
      writeStoredJob(r.job, r.jobToken, user);
    } catch (e) {
      if (e.validation) {
        setValidation(e.validation);
      } else handleError(e);
    } finally {
      setBusy(false);
    }
  }
  async function send() {
    if (!job || runGuard.current || !confirmed) return;
    runGuard.current = true;
    stop.current = false;
    setRunning(true);
    setError("");
    setNotice("");
    let current = job;
    let currentToken = jobToken;
    try {
      while (
        !stop.current &&
        current.invoices.some(
          (i) => i.status === "pending" || i.status === "sending",
        )
      ) {
        const previouslyPending = new Set(
          current.invoices
            .filter((i) => ["pending", "sending"].includes(i.status))
            .map((i) => i.group),
        );
        const r = await api(`/api/jobs/${current.id}/next`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ confirmed: true, jobToken: currentToken }),
        });
        current = r.job;
        currentToken = r.jobToken || currentToken;
        setJob(current);
        setJobToken(currentToken);
        writeStoredJob(current, currentToken, user);
        if (
          current.invoices.some(
            (i) => i.sessionExpired && previouslyPending.has(i.group),
          )
        ) {
          stop.current = true;
          setError(
            "API từ chối phiên đăng nhập. Tải kết quả rồi đăng nhập lại để tiếp tục các hóa đơn chưa gửi.",
          );
          break;
        }
        await new Promise((r) => setTimeout(r, 200));
      }
      setNotice(
        stop.current
          ? "Đã tạm dừng. Tải kết quả trước khi rời trang."
          : "Đã xử lý xong lượt gửi. Kiểm tra từng kết quả trong bảng bên dưới.",
      );
    } catch (e) {
      handleError(e);
      try {
        const r = await api(`/api/jobs/${current.id}`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ jobToken: currentToken }),
        });
        setJob(r.job);
        setJobToken(r.jobToken || currentToken);
        writeStoredJob(r.job, r.jobToken || currentToken, user);
      } catch {}
    } finally {
      runGuard.current = false;
      setRunning(false);
      setConfirmed(false);
    }
  }
  async function downloadResults() {
    if (!job) return;
    setError("");
    try {
      const response = await fetch(`/api/jobs/${job.id}/results`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        cache: "no-store",
        body: JSON.stringify({ jobToken }),
      });
      if (!response.ok) {
        let message = "Không thể tải kết quả.";
        try {
          message = (await response.json()).message || message;
        } catch {}
        const error = new Error(message);
        error.status = response.status;
        throw error;
      }
      const blob = await response.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = "Ket_Qua_Dieu_Chinh.xlsx";
      a.click();
      URL.revokeObjectURL(url);
    } catch (e) {
      handleError(e);
    }
  }
  function exportErrors() {
    if (!validation) return;
    const cell = (s) =>
      '"' +
      String(s ?? "")
        .replace(/^[=+@-]/, "'$&")
        .replaceAll('"', '""') +
      '"';
    const data = [
      ["Dòng Excel", "Số đơn hàng", "Trường", "Lỗi"],
      ...validation.errors.map((e) => [
        e.row,
        e.group,
        labels[e.field] || e.field,
        e.message,
      ]),
    ]
      .map((row) => row.map(cell).join(","))
      .join("\r\n");
    const url = URL.createObjectURL(
      new Blob(["\uFEFF" + data], { type: "text/csv;charset=utf-8" }),
    );
    const a = document.createElement("a");
    a.href = url;
    a.download = "Loi_Kiem_Tra_Excel.csv";
    a.click();
    URL.revokeObjectURL(url);
  }
  const invoices = job?.invoices || [];
  const count = (status) => invoices.filter((i) => i.status === status).length;
  const done = invoices.filter(
    (i) => !["pending", "sending"].includes(i.status),
  ).length;
  const canContinue = invoices.some((i) =>
    ["pending", "sending"].includes(i.status),
  );
  const hasSent = invoices.some((i) => i.status !== "pending");
  const visible = invoices.filter(
    (i) =>
      (filter === "all" || i.status === filter) &&
      `${i.group} ${i.payload.relatedInvoiceSerial} ${i.payload.relatedInvoiceNumber} ${i.payload.inv_buyerDisplayName} ${i.payload.inv_buyerLegalName} ${i.payload.inv_buyerTaxCode} ${i.message}`
        .toLowerCase()
        .includes(query.toLowerCase()),
  );
  const shown = visible.slice(page * 25, (page + 1) * 25);
  const disabled = busy || running;
  if (loading)
    return (
      <main className="loading">
        <span className="spinner" />
        Đang tải công cụ…
      </main>
    );
  if (!user)
    return (
      <main className="login-page">
        <form className="login-form" onSubmit={login}>
          <h1>Đăng nhập M-invoice</h1>
          {error && (
            <div className="alert error" role="alert">
              <Icon name="alert" />
              {error}
            </div>
          )}
          <label>
            Mã số thuế
            <input
              autoComplete="organization"
              required
              placeholder="MST hoặc MST-chi nhánh"
              value={credentials.taxCode}
              onChange={(e) =>
                setCredentials({ ...credentials, taxCode: e.target.value })
              }
              disabled={busy}
            />
          </label>
          <label>
            Tài khoản
            <input
              autoComplete="username"
              required
              placeholder="Nhập tài khoản"
              value={credentials.username}
              onChange={(e) =>
                setCredentials({ ...credentials, username: e.target.value })
              }
              disabled={busy}
            />
          </label>
          <label>
            Mật khẩu
            <input
              type="password"
              autoComplete="current-password"
              required
              placeholder="Nhập mật khẩu"
              value={credentials.password}
              onChange={(e) =>
                setCredentials({ ...credentials, password: e.target.value })
              }
              disabled={busy}
            />
          </label>
          <button className="button primary wide" disabled={busy}>
            {busy ? (
              <>
                <span className="spinner" />
                Đang đăng nhập…
              </>
            ) : (
              <>
                Đăng nhập
                <Icon name="arrow" />
              </>
            )}
          </button>
        </form>
      </main>
    );
  return (
    <div className="app-shell">
      <aside className="sidebar">
        <div className="brand">
          <span className="brand-symbol">m</span>M-invoice
          <span className="brand-tag">TOOLS</span>
        </div>
        <div className="nav-label">KHÔNG GIAN LÀM VIỆC</div>
        <div className="nav-item active">
          <Icon name="grid" />
          Điều chỉnh hàng loạt
        </div>
        <div className="sidebar-guide">
          <span className="mini-icon">
            <Icon name="file" />
          </span>
          <strong>Bắt đầu từ file mẫu</strong>
          <p>Nhập đúng định dạng để kiểm tra và xử lý thuận tiện hơn.</p>
          <a href="/api/template" className="text-link">
            <Icon name="download" size={16} />
            Tải mẫu Excel
          </a>
        </div>
        <div className="sidebar-bottom">
          <span className="connection-dot" />
          Hóa đơn điện tử 2.0<small>Máy chủ .minvoice.app</small>
        </div>
      </aside>
      <div className="main-shell">
        <header className="topbar">
          <span>
            Công cụ khách hàng <b>/</b> Điều chỉnh hóa đơn
          </span>
          <div className="account">
            <span className="avatar">{user.username[0]?.toUpperCase()}</span>
            <div>
              <strong>{user.username}</strong>
              <small>
                {user.taxCode} · {user.unit}
              </small>
            </div>
            <button
              className="icon-button"
              title="Đăng xuất"
              onClick={logout}
              disabled={disabled}
              aria-label="Đăng xuất"
            >
              <Icon name="logout" />
            </button>
          </div>
        </header>
        <main className="workspace">
          <div className="page-heading">
            <div>
              <span className="eyebrow">ĐIỀU CHỈNH TỪ HỆ THỐNG KHÁC</span>
              <h1>Điều chỉnh hóa đơn hàng loạt</h1>
              <p>
                File được kiểm tra tự động. Các dòng cùng số đơn hàng được ghép
                thành một hóa đơn.
              </p>
            </div>
            <a href="/api/template" className="button secondary">
              <Icon name="download" size={18} />
              Tải file mẫu
            </a>
          </div>
          {error && (
            <div className="alert error" role="alert">
              <Icon name="alert" />
              {error}
            </div>
          )}
          {notice && (
            <div className="alert info" role="status">
              <Icon name="check" />
              {notice}
            </div>
          )}
          {!running && (
            <div
              className={`dropzone ${job || validation ? "compact" : ""} ${drag ? "dragging" : ""} ${disabled ? "disabled" : ""}`}
              onDragOver={(e) => {
                e.preventDefault();
                if (!disabled) setDrag(true);
              }}
              onDragLeave={() => setDrag(false)}
              onDrop={(e) => {
                e.preventDefault();
                setDrag(false);
                chooseFile(e.dataTransfer.files[0]);
              }}
            >
              <input
                ref={fileInput}
                type="file"
                accept=".xlsx"
                disabled={disabled}
                aria-label="Chọn file Excel"
                onChange={(e) => {
                  const next = e.target.files?.[0];
                  e.target.value = "";
                  chooseFile(next);
                }}
                hidden
                id="excel-file"
              />
              {busy && file ? (
                <strong role="status">Đang kiểm tra {file.name}…</strong>
              ) : (
                <>
                  {(job || validation) && (
                    <strong>{job?.fileName || file?.name}</strong>
                  )}
                  <button
                    type="button"
                    disabled={disabled}
                    onClick={() => fileInput.current?.click()}
                    className={
                      job || validation
                        ? "button secondary small"
                        : "button primary"
                    }
                  >
                    <Icon name="upload" size={18} />
                    {validation
                      ? "Tải lại file đã sửa"
                      : job
                        ? "Chọn file khác"
                        : "Chọn file Excel"}
                  </button>
                  {!job && !validation && (
                    <>
                      <strong>hoặc kéo thả file .xlsx vào đây</strong>
                      <small>Tối đa 10 MB · 10.000 dòng · 1.000 hóa đơn</small>
                    </>
                  )}
                </>
              )}
            </div>
          )}
          {validation && (
            <section className="panel">
              <div className="section-title between">
                <div>
                  <h2>Phát hiện {validation.errors.length} lỗi dữ liệu</h2>
                  <p>
                    Sửa các dòng dưới đây trong file Excel rồi tải lại. Chưa có
                    yêu cầu điều chỉnh nào được gửi.
                  </p>
                </div>
                <button
                  className="button secondary small"
                  onClick={exportErrors}
                >
                  <Icon name="download" size={16} />
                  Tải danh sách lỗi
                </button>
              </div>
              <div className="table-wrap">
                <table>
                  <thead>
                    <tr>
                      <th>Dòng Excel</th>
                      <th>Số đơn hàng</th>
                      <th>Trường dữ liệu</th>
                      <th>Nội dung cần sửa</th>
                    </tr>
                  </thead>
                  <tbody>
                    {validation.errors.slice(0, 200).map((e, i) => (
                      <tr key={i}>
                        <td>
                          <span className="row-number">{e.row}</span>
                        </td>
                        <td>{e.group || "—"}</td>
                        <td>{labels[e.field] || e.field}</td>
                        <td className="error-text">{e.message}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              {validation.errors.length > 200 && (
                <p className="table-note">
                  Hiển thị 200 lỗi đầu tiên. Tải danh sách để xem đầy đủ.
                </p>
              )}
            </section>
          )}
          {job && (
            <>
              {hasSent && (
                <section className="metrics">
                  <div className="metric">
                    <span>Tổng hóa đơn</span>
                    <strong>
                      {invoices.length}
                      <small>
                        {invoices.reduce((s, i) => s + i.rows.length, 0)} dòng
                        Excel
                      </small>
                    </strong>
                  </div>
                  <div className="metric">
                    <span>Thành công</span>
                    <strong className="green-text">
                      {count("success")}
                      <small>Đã tạo / đã có kết quả</small>
                    </strong>
                  </div>
                  <div className="metric">
                    <span>Bị từ chối</span>
                    <strong className="red-text">
                      {count("failed")}
                      <small>Có phản hồi lỗi từ API</small>
                    </strong>
                  </div>
                  <div className="metric">
                    <span>Cần đối chiếu</span>
                    <strong className="amber-text">
                      {count("unknown")}
                      <small>Không tự động gửi lại</small>
                    </strong>
                  </div>
                </section>
              )}
              <section className="panel results-panel">
                <div className="section-title between">
                  <div>
                    <h2>
                      {hasSent ? "Kết quả điều chỉnh" : "Xem trước hóa đơn"}
                    </h2>
                    <p className="file-caption">
                      {running && job.fileName + " · "}
                      {invoices.length} hóa đơn ·{" "}
                      {invoices.reduce((sum, i) => sum + i.rows.length, 0)} dòng
                      · Tổng tiền{" "}
                      {money(
                        invoices.reduce(
                          (sum, i) => sum + i.payload.inv_TotalAmount,
                          0,
                        ),
                      )}{" "}
                      đ
                    </p>
                  </div>
                  {hasSent && (
                    <button
                      type="button"
                      className="button secondary small"
                      onClick={downloadResults}
                    >
                      <Icon name="download" size={16} />
                      Tải kết quả Excel
                    </button>
                  )}
                </div>
                {canContinue && (
                  <div className="send-area">
                    {running ? (
                      <strong>Đang gửi hóa đơn…</strong>
                    ) : (
                      <label className="confirm-check">
                        <input
                          type="checkbox"
                          checked={confirmed}
                          onChange={(e) => setConfirmed(e.target.checked)}
                        />
                        <span>
                          Tôi đã kiểm tra và đồng ý tạo {invoices.length - done}{" "}
                          hóa đơn điều chỉnh.
                        </span>
                      </label>
                    )}
                    {running ? (
                      <button
                        className="button secondary"
                        onClick={() => {
                          stop.current = true;
                          setNotice(
                            "Sẽ dừng sau khi yêu cầu hiện tại có kết quả.",
                          );
                        }}
                      >
                        Tạm dừng sau hóa đơn hiện tại
                      </button>
                    ) : (
                      <button
                        className="button primary"
                        onClick={send}
                        disabled={!confirmed || busy}
                      >
                        <Icon name="arrow" size={18} />
                        {hasSent
                          ? "Tiếp tục hóa đơn chưa gửi"
                          : `Gửi ${count("pending")} hóa đơn`}
                      </button>
                    )}
                  </div>
                )}
                {hasSent && (
                  <div className="progress-area">
                    <div>
                      <strong>
                        {running
                          ? "Đang xử lý lần lượt từng hóa đơn"
                          : `${done}/${invoices.length} hóa đơn đã có kết quả`}
                      </strong>
                      <span>{Math.round((done / invoices.length) * 100)}%</span>
                    </div>
                    <progress
                      max={invoices.length}
                      value={done}
                      aria-label="Tiến độ điều chỉnh"
                    />
                    <small>
                      Giữ trang mở và tải kết quả khi hoàn tất. Nếu mất kết nối,
                      hãy đối chiếu trên M-invoice trước khi gửi lại.
                    </small>
                  </div>
                )}
                <div className="table-toolbar">
                  <input
                    aria-label="Tìm hóa đơn"
                    placeholder="Tìm số đơn hàng, ký hiệu, số hóa đơn, người mua…"
                    value={query}
                    onChange={(e) => {
                      setQuery(e.target.value);
                      setPage(0);
                    }}
                  />
                  <select
                    aria-label="Lọc trạng thái"
                    value={filter}
                    onChange={(e) => {
                      setFilter(e.target.value);
                      setPage(0);
                    }}
                  >
                    <option value="all">Tất cả trạng thái</option>
                    {Object.entries(states).map(([key, [text]]) => (
                      <option value={key} key={key}>
                        {text}
                      </option>
                    ))}
                  </select>
                </div>
                <div className="table-wrap">
                  <table>
                    <thead>
                      <tr>
                        <th>Hóa đơn / dòng nguồn</th>
                        <th>Người mua</th>
                        <th className="number">Tổng điều chỉnh</th>
                        <th>Trạng thái</th>
                        <th>Kết quả / chi tiết</th>
                      </tr>
                    </thead>
                    <tbody>
                      {shown.map((i) => (
                        <tr key={i.group}>
                          <td>
                            <strong>
                              Đơn hàng: {i.payload.so_benh_an || "—"}
                            </strong>
                            <small>
                              Gốc: {i.payload.relatedTemplateCode}
                              {i.payload.relatedInvoiceSerial} · Số{" "}
                              {i.payload.relatedInvoiceNumber}
                            </small>
                            <small>Dòng {i.rows.join(", ")}</small>
                          </td>
                          <td>
                            <strong>
                              {i.payload.inv_buyerLegalName ||
                                i.payload.inv_buyerDisplayName}
                            </strong>
                            <small>
                              {i.payload.inv_buyerTaxCode || "Không có MST"}
                            </small>
                            <small>
                              {i.payload.inv_buyerEmail || "Không có email"}
                            </small>
                          </td>
                          <td className="number amount">
                            {money(i.payload.inv_TotalAmount)}
                            <small>
                              VND · {i.payload.details[0].data.length} mặt hàng
                            </small>
                          </td>
                          <td>
                            <Badge status={i.status} />
                            {i.code && <small>Mã: {i.code}</small>}
                          </td>
                          <td className="result-cell">
                            <p
                              className={
                                i.status === "failed" ? "error-text" : ""
                              }
                            >
                              {i.message}
                            </p>
                            {i.invoiceId && (
                              <small className="invoice-id">
                                ID: {i.invoiceId}
                              </small>
                            )}
                            <details>
                              <summary>Xem nội dung hóa đơn</summary>
                              <div className="invoice-detail">
                                <p>
                                  <b>Ký hiệu điều chỉnh:</b>{" "}
                                  {i.payload.inv_invoiceSeries}
                                </p>
                                <p>
                                  <b>Ngày điều chỉnh:</b>{" "}
                                  {i.payload.inv_invoiceIssuedDate}
                                </p>
                                <p>
                                  <b>Ngày gốc:</b>{" "}
                                  {i.payload.relatedInvoiceDate}
                                </p>
                                <p>
                                  <b>Địa chỉ:</b>{" "}
                                  {i.payload.inv_buyerAddressLine || "—"}
                                </p>
                                <p>
                                  <b>Lý do:</b> {i.payload.ghi_chu}
                                </p>
                                {i.payload.details[0].data.map((l, index) => (
                                  <div className="line-preview" key={index}>
                                    <strong>
                                      {index + 1}. {l.inv_itemName}
                                    </strong>
                                    <span>
                                      {l.inv_quantity} {l.inv_unitCode} ×{" "}
                                      {money(l.inv_unitPrice)} · Thuế{" "}
                                      {l.ma_thue}%
                                    </span>
                                    <b>{money(l.inv_TotalAmount)} VND</b>
                                  </div>
                                ))}
                              </div>
                            </details>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                  {!shown.length && (
                    <div className="empty-state">
                      Không tìm thấy hóa đơn phù hợp.
                    </div>
                  )}
                </div>
                {(visible.length > 25 || page > 0) && (
                  <div className="pagination">
                    <span>
                      {visible.length} hóa đơn · Trang {page + 1}/
                      {Math.max(1, Math.ceil(visible.length / 25))}
                    </span>
                    <div>
                      <button
                        className="button secondary small"
                        disabled={page === 0}
                        onClick={() => setPage((p) => p - 1)}
                      >
                        Trước
                      </button>
                      <button
                        className="button secondary small"
                        disabled={(page + 1) * 25 >= visible.length}
                        onClick={() => setPage((p) => p + 1)}
                      >
                        Sau
                      </button>
                    </div>
                  </div>
                )}
                {count("unknown") > 0 && (
                  <div className="alert warning">
                    <Icon name="alert" />
                    <span>
                      Hóa đơn <b>cần đối chiếu</b> có thể đã được API tiếp nhận.
                      Kiểm tra trên phần mềm hóa đơn trước khi tạo lượt điều
                      chỉnh khác.
                    </span>
                  </div>
                )}
              </section>
            </>
          )}
          <footer className="workspace-footer">
            <span>
              <Icon name="shield" size={14} />
              Chỉ tạo điều chỉnh sau khi xác nhận
            </span>
            <span>M-invoice · Công cụ hỗ trợ khách hàng</span>
          </footer>
        </main>
      </div>
    </div>
  );
}
