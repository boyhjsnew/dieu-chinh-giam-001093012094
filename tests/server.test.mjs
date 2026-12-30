import test from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { sealSession, openSession, tenantHost } from "../lib/auth.mjs";
import { classifyResponse, loginAccount } from "../lib/upstream.mjs";
import {
  createJob,
  getJob,
  sendNext,
  sealJob,
  openJob,
  loadJob,
} from "../lib/jobs.mjs";
const secret = Buffer.alloc(32, 7);
const identity = {
  taxCode: "0106026495-998",
  username: "test-user",
  token: "private-test-token",
};
test("session is encrypted, tamper resistant and expires", () => {
  const encoded = sealSession(
    { ...identity, expires: Date.now() + 10000 },
    secret,
  );
  assert.equal(encoded.includes("private-test-token"), false);
  assert.equal(openSession(encoded, secret).token, identity.token);
  assert.equal(openSession(encoded.slice(0, -6) + "xxxxxx", secret), null);
  assert.equal(
    openSession(sealSession({ ...identity, expires: 1 }, secret), secret),
    null,
  );
});
test("host always uses .app, keeps tax branch and rejects arbitrary hosts", () => {
  assert.equal(
    tenantHost("0106026495-998"),
    "https://0106026495-998.minvoice.app",
  );
  assert.throws(() => tenantHost("evil.com"));
  assert.throws(() => tenantHost("0106026495/../"));
});
test("classifies confirmed success, business rejection and ambiguous responses", () => {
  assert.equal(
    classifyResponse(
      200,
      '{"code":"00","data":{"inv_InvoiceAuth_id":"new-id"}}',
    ).status,
    "success",
  );
  assert.equal(
    classifyResponse(200, '{"code":"99","message":"Sai hóa đơn"}').message,
    "Sai hóa đơn",
  );
  for (const [http, body] of [
    [200, "<html>"],
    [502, "bad gateway"],
    [200, "{}"],
    [408, "timeout"],
  ])
    assert.equal(classifyResponse(http, body).status, "unknown");
});
test("login uses JSON and the exact .app host and normalizes token", async () => {
  let sent;
  const session = await loginAccount(
    {
      taxCode: "000000000000",
      username: "test",
      password: "test-only",
      ma_dvcs: "CN01",
    },
    async (url, options) => {
      sent = { url, options };
      return new Response(
        JSON.stringify({ data: { token: "Bear secret-token" } }),
        { status: 200 },
      );
    },
  );
  assert.equal(session.taxCode, "000000000000");
  assert.equal(sent.options.method, "POST");
  assert.equal(session.token, "secret-token");
  assert.equal(sent.url, "https://000000000000.minvoice.app/api/Account/Login");
  assert.deepEqual(JSON.parse(sent.options.body), {
    taxCode: "000000000000",
    username: "test",
    password: "test-only",
    ma_dvcs: "CN01",
  });
});
test("12-digit login accepts a top-level token and restores the session", async () => {
  const input = {
    taxCode: "000000000000",
    username: "test",
    password: "test-only",
  };
  const session = await loginAccount(input, async (url, options) => {
    assert.deepEqual(JSON.parse(options.body), { ...input, ma_dvcs: "VP" });
    return Response.json({
      code: "00",
      message: "Thành công",
      ok: true,
      token: "test+/=",
    });
  });
  const key = Buffer.alloc(32, 1);
  assert.equal(session.token, "test+/=");
  assert.deepEqual(openSession(sealSession(session, key), key), session);
});
async function fixture(t) {
  const dir = await mkdtemp(path.join(tmpdir(), "minvoice-jobs-"));
  t.after(() => rm(dir, { recursive: true, force: true }));
  return dir;
}
const invoices = () => [
  {
    group: "DC1",
    rows: [2, 3],
    payload: {
      isOtherSystem: true,
      inv_invoiceSeries: "1C25MMP",
      relatedInvoiceNumber: "789",
      details: [{ data: [] }],
    },
  },
];
test("preparing is read-only upstream; result persists and same invoice never resends", async (t) => {
  const dir = await fixture(t);
  let calls = 0;
  const send = async () => {
    calls++;
    return {
      status: "success",
      code: "00",
      message: "OK",
      invoiceId: "created",
    };
  };
  const job = await createJob(identity, invoices(), "test.xlsx", dir);
  assert.equal(calls, 0);
  await sendNext(identity, job.id, send, dir);
  await sendNext(identity, job.id, send, dir);
  const repeat = await createJob(identity, invoices(), "again.xlsx", dir);
  await sendNext(identity, repeat.id, send, dir);
  assert.equal(calls, 1);
  assert.equal(
    (await getJob(identity, job.id, dir)).invoices[0].status,
    "success",
  );
  await assert.rejects(
    () => getJob({ ...identity, username: "other" }, job.id, dir),
    /không tồn tại/,
  );
});
test("network ambiguity is recorded, never automatically retried", async (t) => {
  const dir = await fixture(t);
  let calls = 0;
  const send = async () => {
    calls++;
    throw new Error("network down");
  };
  const job = await createJob(identity, invoices(), "test.xlsx", dir);
  const r = await sendNext(identity, job.id, send, dir);
  assert.equal(r.invoices[0].status, "unknown");
  const repeat = await createJob(identity, invoices(), "again.xlsx", dir);
  await sendNext(identity, repeat.id, send, dir);
  assert.equal(calls, 1);
});
test("concurrent sends cannot create two invoices", async (t) => {
  const dir = await fixture(t);
  let calls = 0;
  const send = async () => {
    calls++;
    await new Promise((r) => setTimeout(r, 30));
    return { status: "success", code: "00", message: "OK" };
  };
  const job = await createJob(identity, invoices(), "test.xlsx", dir);
  await Promise.allSettled([
    sendNext(identity, job.id, send, dir),
    sendNext(identity, job.id, send, dir),
  ]);
  assert.equal(calls, 1);
});
test("recovers recorded success after job write was interrupted", async (t) => {
  const dir = await fixture(t);
  const job = await createJob(identity, invoices(), "test.xlsx", dir);
  await sendNext(
    identity,
    job.id,
    async () => ({
      status: "success",
      code: "00",
      message: "OK",
      invoiceId: "saved-id",
    }),
    dir,
  );
  const { readdir, readFile, writeFile } = await import("node:fs/promises");
  const folders = await readdir(path.join(dir, "jobs"));
  const jobFile = path.join(dir, "jobs", folders[0], job.id + ".json");
  const saved = JSON.parse(await readFile(jobFile, "utf8"));
  saved.invoices[0].status = "sending";
  await writeFile(jobFile, JSON.stringify(saved));
  const result = await sendNext(
    identity,
    job.id,
    () => {
      throw Error("must not send");
    },
    dir,
  );
  assert.equal(result.invoices[0].status, "success");
  assert.equal(result.invoices[0].invoiceId, "saved-id");
});
test("sealed job token lets send continue when disk job is missing", async (t) => {
  const dir = await fixture(t);
  const empty = await fixture(t);
  const job = await createJob(identity, invoices(), "test.xlsx", dir);
  const key = Buffer.alloc(32, 9);
  const token = sealJob(job, identity, key);
  assert.equal(openJob(token, identity, key).id, job.id);
  assert.equal(openJob(token, { ...identity, username: "other" }, key), null);
  assert.equal(openJob(token.slice(0, -4) + "xxxx", identity, key), null);
  let calls = 0;
  const send = async () => {
    calls++;
    return { status: "success", code: "00", message: "OK" };
  };
  const carried = openJob(token, identity, key);
  await assert.rejects(() => loadJob(identity, job.id, empty), /không tồn tại/);
  const sent = await sendNext(identity, job.id, send, empty, carried);
  assert.equal(calls, 1);
  assert.equal(sent.invoices[0].status, "success");
  const replay = await sendNext(identity, job.id, send, empty, sent);
  assert.equal(calls, 1);
  assert.equal(replay.invoices[0].status, "success");
});
test("raw JSON null is unknown; recognized business failure can be retried in a new job", async (t) => {
  assert.equal(classifyResponse(200, "null").status, "unknown");
  const dir = await fixture(t);
  let count = 0;
  const sender = async () => {
    count++;
    return count === 1
      ? { status: "failed", code: "99", message: "Sai dữ liệu" }
      : { status: "success", code: "00", message: "OK" };
  };
  const first = await createJob(identity, invoices(), "test.xlsx", dir);
  await sendNext(identity, first.id, sender, dir);
  const next = await createJob(identity, invoices(), "again.xlsx", dir);
  await sendNext(identity, next.id, sender, dir);
  assert.equal(count, 2);
});
