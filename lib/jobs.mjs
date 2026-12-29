import { randomUUID, createHash } from "node:crypto";
import {
  mkdir,
  readFile,
  writeFile,
  rename,
  rm,
  stat,
  readdir,
} from "node:fs/promises";
import path from "node:path";
import { DATA_DIR, ownerKey, tenantKey } from "./auth.mjs";
const now = () => new Date().toISOString();
async function read(file) {
  try {
    return JSON.parse(await readFile(file, "utf8"));
  } catch (e) {
    if (e.code === "ENOENT") return null;
    throw e;
  }
}
async function save(file, value) {
  await mkdir(path.dirname(file), { recursive: true, mode: 0o700 });
  const temp = file + "." + randomUUID() + ".tmp";
  await writeFile(temp, JSON.stringify(value), { mode: 0o600 });
  await rename(temp, file);
}
async function lock(file) {
  await mkdir(path.dirname(file), { recursive: true, mode: 0o700 });
  try {
    await mkdir(file);
  } catch (e) {
    if (e.code !== "EEXIST") throw e;
    const info = await stat(file);
    if (Date.now() - info.mtimeMs > 90000) {
      await rm(file, { recursive: true, force: true });
      await mkdir(file);
    } else {
      const err = new Error("Đang có yêu cầu xử lý. Vui lòng đợi.");
      err.status = 409;
      throw err;
    }
  }
  return () => rm(file, { recursive: true, force: true });
}
const jobPath = (session, id, dir) => {
  if (!/^[a-f0-9-]{36}$/.test(id))
    throw new Error("Mã lượt xử lý không hợp lệ.");
  return path.join(dir, "jobs", ownerKey(session), id + ".json");
};
const fingerprint = (session, payload) =>
  createHash("sha256")
    .update(JSON.stringify([tenantKey(session), payload]))
    .digest("hex");
export async function createJob(session, invoices, fileName, dir = DATA_DIR) {
  const job = {
    id: randomUUID(),
    fileName: String(fileName).slice(0, 200),
    createdAt: now(),
    updatedAt: now(),
    invoices: invoices.map((item) => ({
      ...item,
      status: "pending",
      code: "",
      message: "Chưa gửi",
      updatedAt: now(),
    })),
  };
  await save(jobPath(session, job.id, dir), job);
  return job;
}
export async function getJob(session, id, dir = DATA_DIR) {
  const job = await read(jobPath(session, id, dir));
  if (!job) {
    const e = new Error(
      "Lượt xử lý không tồn tại hoặc không thuộc tài khoản hiện tại.",
    );
    e.status = 404;
    throw e;
  }
  return job;
}
export async function latestJob(session, dir = DATA_DIR) {
  const directory = path.join(dir, "jobs", ownerKey(session));
  let files;
  try {
    files = await readdir(directory);
  } catch (e) {
    if (e.code === "ENOENT") return null;
    throw e;
  }
  const jobs = await Promise.all(
    files
      .filter((f) => /^[a-f0-9-]{36}\.json$/.test(f))
      .map((f) => read(path.join(directory, f))),
  );
  return (
    jobs
      .filter(Boolean)
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt))[0] || null
  );
}
export async function sendNext(session, id, sender, dir = DATA_DIR) {
  const file = jobPath(session, id, dir);
  const release = await lock(file + ".lock");
  try {
    const job = await getJob(session, id, dir);
    // A previous process died after reserving a send. Never guess that it failed.
    const stranded = job.invoices.find((i) => i.status === "sending");
    if (stranded) {
      const recorded = await read(
        path.join(
          dir,
          "records",
          fingerprint(session, stranded.payload) + ".json",
        ),
      );
      if (
        recorded &&
        ["success", "failed", "unknown"].includes(recorded.status)
      )
        Object.assign(stranded, recorded);
      else {
        stranded.status = "unknown";
        stranded.message =
          "Lượt gửi trước bị gián đoạn. Cần đối chiếu trên phần mềm hóa đơn; không tự gửi lại.";
      }
      stranded.updatedAt = now();
      job.updatedAt = now();
      await save(file, job);
      return job;
    }
    const item = job.invoices.find((i) => i.status === "pending");
    if (!item) return job;
    const recordFile = path.join(
      dir,
      "records",
      fingerprint(session, item.payload) + ".json",
    );
    let releaseRecord;
    try {
      releaseRecord = await lock(recordFile + ".lock");
    } catch (e) {
      if (e.status === 409) return job;
      throw e;
    }
    try {
      const record = await read(recordFile);
      if (record && record.status !== "failed") {
        Object.assign(item, {
          status: record.status === "success" ? "success" : "unknown",
          code: record.code || "",
          invoiceId: record.invoiceId || "",
          message:
            record.status === "success"
              ? "Đã tạo thành công trước đó; không gửi trùng."
              : "Nội dung này đã được gửi nhưng chưa xác định kết quả. Cần đối chiếu trên phần mềm hóa đơn.",
          updatedAt: now(),
        });
      } else {
        item.status = "sending";
        item.message = "Đang gửi";
        item.updatedAt = now();
        await save(file, job);
        await save(recordFile, {
          status: "sending",
          jobId: id,
          updatedAt: now(),
        });
        let result;
        try {
          result = await sender(session, item.payload);
        } catch {
          result = {
            status: "unknown",
            code: "NETWORK",
            message:
              "Kết nối gián đoạn; cần đối chiếu trên phần mềm hóa đơn. Không tự gửi lại.",
          };
        }
        if (!["success", "failed", "unknown"].includes(result?.status))
          result = {
            status: "unknown",
            code: "",
            message:
              "Kết quả API không xác định. Cần đối chiếu trên phần mềm hóa đơn.",
          };
        Object.assign(item, result, { updatedAt: now() });
        await save(recordFile, { ...result, jobId: id, updatedAt: now() });
      }
      job.updatedAt = now();
      await save(file, job);
      return job;
    } finally {
      await releaseRecord();
    }
  } finally {
    await release();
  }
}
