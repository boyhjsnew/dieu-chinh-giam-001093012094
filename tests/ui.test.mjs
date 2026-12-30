import test, { after } from "node:test";
import assert from "node:assert/strict";
import { readFile, writeFile, unlink } from "node:fs/promises";
import { createRequire } from "node:module";
import { JSDOM } from "jsdom";
import React from "react";
const dom = new JSDOM("<!doctype html><html><body></body></html>", {
  url: "http://localhost:3002",
});
Object.assign(globalThis, {
  window: dom.window,
  document: dom.window.document,
  navigator: dom.window.navigator,
  HTMLElement: dom.window.HTMLElement,
  FormData: dom.window.FormData,
  sessionStorage: dom.window.sessionStorage,
  IS_REACT_ACT_ENVIRONMENT: true,
});
const require = createRequire(import.meta.url);
const swc = require("next/dist/build/swc");
const source = await readFile(
  new URL("../components/AdjustmentTool.jsx", import.meta.url),
  "utf8",
);
process.env.NEXT_PUBLIC_DEFAULT_TAX_CODE = "000000000000";
const generated = new URL("../components/.test-ui.mjs", import.meta.url);
await writeFile(
  generated,
  swc.transformSync(source, {
    jsc: {
      parser: { syntax: "ecmascript", jsx: true },
      target: "es2020",
      transform: { react: { runtime: "automatic" } },
    },
    module: { type: "es6" },
  }).code,
);
after(async () => {
  await unlink(generated);
  dom.window.close();
});
const { default: Tool } = await import(generated.href);
const { render, fireEvent, waitFor, cleanup } =
  await import("@testing-library/react");
const response = (body, status = 200) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json" },
  });
const user = { taxCode: "0106026495-998", username: "test-user", unit: "VP" };
const invoice = {
  group: "DC001",
  rows: [2],
  status: "pending",
  message: "Chưa gửi",
  payload: {
    inv_invoiceSeries: "1C25MMP",
    relatedInvoiceNumber: "789",
    relatedTemplateCode: "1",
    relatedInvoiceSerial: "C25TMM",
    relatedInvoiceDate: "2024-08-01",
    inv_invoiceIssuedDate: "2025-08-25",
    inv_TotalAmount: 129600,
    inv_buyerDisplayName: "Khách hàng",
    inv_buyerTaxCode: "0106026495",
    details: [
      {
        data: [
          {
            inv_itemName: "Hàng hóa",
            inv_quantity: 1,
            inv_unitCode: "Phần",
            inv_unitPrice: 120000,
            ma_thue: 8,
            inv_TotalAmount: 129600,
          },
        ],
      },
    ],
  },
};
const job = {
  id: "test-id",
  fileName: "test.xlsx",
  createdAt: "2026-12-28T03:00:00Z",
  invoices: [invoice],
};
test("login screen posts account credentials and clears password on success", async (t) => {
  t.after(cleanup);
  let posted;
  globalThis.fetch = async (url, options) => {
    if (url === "/api/session") return response({ message: "Hết phiên" }, 401);
    if (url === "/api/login") {
      posted = JSON.parse(options.body);
      return response({ user });
    }
    if (url === "/api/jobs/latest") return response({ job: null });
    throw Error(url);
  };
  const view = render(React.createElement(Tool));
  await view.findByRole("heading", { name: "Đăng nhập M-invoice" });
  assert.equal(view.getByLabelText("Mã số thuế").value, "000000000000");
  assert.equal(view.queryByText(/Máy chủ đăng nhập/), null);
  assert.equal(view.queryByLabelText(/Mã đơn vị/), null);
  fireEvent.change(view.getByLabelText("Mã số thuế"), {
    target: { value: user.taxCode },
  });
  fireEvent.change(view.getByLabelText("Tài khoản"), {
    target: { value: "test-user" },
  });
  fireEvent.change(view.getByLabelText("Mật khẩu"), {
    target: { value: "test-password" },
  });
  fireEvent.click(view.getByRole("button", { name: "Đăng nhập" }));
  await view.findByRole("heading", { name: "Điều chỉnh hóa đơn hàng loạt" });
  assert.equal(posted.taxCode, user.taxCode);
  assert.equal(posted.ma_dvcs, "VP");
  assert.equal("unit" in posted, false);
  assert.equal(view.queryByLabelText("Mật khẩu"), null);
});
test("validation failures show source Excel row and block sending", async (t) => {
  t.after(cleanup);
  let sent = 0;
  globalThis.fetch = async (url) => {
    if (url === "/api/session") return response({ user });
    if (url === "/api/jobs/latest") return response({ job: null });
    if (url === "/api/prepare")
      return response(
        {
          validation: {
            errors: [
              {
                row: 8,
                group: "DC001",
                field: "buyerEmail",
                message: "Email sai định dạng.",
              },
            ],
            invoices: [],
          },
        },
        422,
      );
    sent++;
    throw Error(url);
  };
  const view = render(React.createElement(Tool));
  await view.findByRole("heading", { name: "Điều chỉnh hóa đơn hàng loạt" });
  const file = new dom.window.File(["test"], "test.xlsx");
  fireEvent.change(view.container.querySelector("input[type=file]"), {
    target: { files: [file] },
  });
  await view.findByText("Email sai định dạng.");
  assert.ok(view.getByText("8"));
  assert.equal(view.queryByRole("checkbox"), null);
  assert.equal(sent, 0);
});
test("confirmed send shows upstream invoice error without resending on another click", async (t) => {
  t.after(cleanup);
  let sent = 0;
  globalThis.fetch = async (url, options) => {
    if (url === "/api/session") return response({ user });
    if (url === "/api/jobs/latest") return response({ job });
    if (url.endsWith("/next")) {
      sent++;
      assert.equal(JSON.parse(options.body).confirmed, true);
      return response({
        job: {
          ...job,
          invoices: [
            {
              ...invoice,
              status: "failed",
              code: "99",
              message: "Hóa đơn gốc không tồn tại",
            },
          ],
        },
      });
    }
    throw Error(url);
  };
  const view = render(React.createElement(Tool));
  const button = await view.findByRole("button", {
    name: "Gửi 1 hóa đơn",
  });
  assert.equal(button.disabled, true);
  fireEvent.click(view.getByRole("checkbox"));
  assert.equal(button.disabled, false);
  fireEvent.click(button);
  await view.findByText("Hóa đơn gốc không tồn tại");
  await waitFor(() =>
    assert.equal(view.queryByRole("button", { name: /Tạm dừng/ }), null),
  );
  assert.equal(sent, 1);
  assert.equal(view.queryByRole("button", { name: /Gửi 1 hóa đơn/ }), null);
});
test("a historic expired session does not stop a resumed batch after re-login", async (t) => {
  t.after(cleanup);
  let sent = 0;
  const resumed = {
    ...job,
    invoices: [
      {
        ...invoice,
        group: "OLD",
        status: "failed",
        sessionExpired: true,
        message: "Hết phiên",
      },
      { ...invoice, group: "NEW1" },
      { ...invoice, group: "NEW2" },
    ],
  };
  globalThis.fetch = async (url) => {
    if (url === "/api/session") return response({ user });
    if (url === "/api/jobs/latest") return response({ job: resumed });
    if (url.endsWith("/next")) {
      sent++;
      resumed.invoices[sent] = {
        ...resumed.invoices[sent],
        status: "success",
        message: "Đã tạo",
      };
      return response({ job: resumed });
    }
    throw Error(url);
  };
  const view = render(React.createElement(Tool));
  const button = await view.findByRole("button", {
    name: "Tiếp tục hóa đơn chưa gửi",
  });
  fireEvent.click(view.getByRole("checkbox"));
  fireEvent.click(button);
  await waitFor(() => assert.equal(sent, 2));
});

test("upload previews automatically and replacing the file resets consent", async (t) => {
  t.after(cleanup);
  const uploads = [];
  let sends = 0;
  globalThis.fetch = async (url, options) => {
    if (url === "/api/session") return response({ user });
    if (url === "/api/jobs/latest") return response({ job: null });
    if (url === "/api/prepare") {
      const fileName = options.body.get("file").name;
      uploads.push(fileName);
      return response({ job: { ...job, fileName } });
    }
    sends++;
    throw Error(url);
  };
  const view = render(React.createElement(Tool));
  const input = await view.findByLabelText("Chọn file Excel");
  const file = new dom.window.File(["test"], "first.xlsx");
  fireEvent.change(input, { target: { files: [file] } });
  await view.findByText("first.xlsx");
  assert.ok(view.getByText(/Tổng tiền 129.600 đ/));
  fireEvent.click(view.getByRole("checkbox"));
  const next = new dom.window.File(["test"], "second.xlsx");
  fireEvent.drop(input.parentElement, { dataTransfer: { files: [next] } });
  await view.findByText("second.xlsx");
  assert.deepEqual(uploads, ["first.xlsx", "second.xlsx"]);
  assert.equal(view.getByRole("checkbox").checked, false);
  assert.equal(
    view.getByRole("button", { name: "Gửi 1 hóa đơn" }).disabled,
    true,
  );
  assert.equal(sends, 0);
});
