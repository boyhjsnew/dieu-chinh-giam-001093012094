import test from "node:test";
import assert from "node:assert/strict";
import { validateRows, parseDate, validTaxCode } from "../lib/invoices.mjs";
const line = (extra = {}) => ({
  reference: "0001",
  series: "1C25MMP",
  date: "25/08/2025",
  buyerName: "Nguyễn Văn A",
  buyerLegal: "Công ty",
  buyerTax: "0106026495",
  buyerEmail: "abc@example.com",
  buyerAddress: "Hà Nội",
  relatedDate: "2024-08-01",
  relatedTemplate: "1",
  relatedSerial: "C25TMM",
  relatedNumber: "789",
  reason: "Sai số lượng",
  itemCode: "HH001",
  itemName: "Hàng hóa",
  unit: "Phần",
  quantity: 1,
  price: 120000,
  discount: 0,
  beforeTax: 120000,
  taxRate: 8,
  taxAmount: 9600,
  total: 129600,
  ...extra,
});
test("builds exact external payload and groups details; totals from lines", () => {
  const r = validateRows([
    { row: 2, values: line() },
    {
      row: 3,
      values: line({
        quantity: 2,
        price: 245000,
        beforeTax: 490000,
        taxAmount: 39200,
        total: 529200,
      }),
    },
  ]);
  assert.deepEqual(r.errors, []);
  const p = r.invoices[0].payload;
  assert.equal(p.isOtherSystem, true);
  assert.equal(p.inv_TotalAmount, 658800);
  assert.equal(p.inv_vatAmount, 48800);
  assert.equal(p.relatedInvoiceProperty, 2);
  assert.equal(p.relatedInvoiceType, 1);
  assert.equal(p.relatedInvoiceNumber, "789");
  assert.equal(p.inv_invoiceIssuedDate, "2025-08-25");
  assert.equal(p.details[0].data.length, 2);
  assert.equal(p.details[0].data[1].stt_rec0, 2);
  assert.equal("inv_InvoiceAuth_id" in p, false);
});
test("rejects inconsistent header fields within group", () => {
  const r = validateRows([
    { row: 2, values: line() },
    { row: 4, values: line({ buyerTax: "" }) },
  ]);
  assert.ok(r.errors.some((e) => e.row === 4 && e.field === "buyerTax"));
});
test("collects errors including actual sparse row number", () => {
  const r = validateRows([
    {
      row: 8,
      values: line({
        buyerEmail: "a@",
        buyerTax: "123",
        relatedDate: "31/02/2025",
        total: 0,
        reason: "",
      }),
    },
  ]);
  for (const field of [
    "buyerEmail",
    "buyerTax",
    "relatedDate",
    "total",
    "reason",
  ])
    assert.ok(
      r.errors.some((e) => e.field === field && e.row === 8),
      field,
    );
});
test("accepts negative adjustments and optional buyer tax/email", () => {
  const r = validateRows([
    {
      row: 2,
      values: line({
        quantity: -1,
        beforeTax: -120000,
        taxAmount: -9600,
        total: -129600,
        buyerTax: "",
        buyerEmail: "",
      }),
    },
  ]);
  assert.deepEqual(r.errors, []);
});
test("rejects nonnumeric text instead of coercing it to zero", () => {
  const r = validateRows([
    { row: 2, values: line({ quantity: "abc", taxRate: "bad" }) },
  ]);
  assert.ok(r.errors.some((e) => e.field === "quantity"));
  assert.ok(r.errors.some((e) => e.field === "taxRate"));
});
test("supports dates without rolling invalid calendar dates", () => {
  assert.equal(parseDate("2025-08-25"), "2025-08-25");
  assert.equal(parseDate("25/08/2025"), "2025-08-25");
  assert.equal(parseDate("31/02/2025"), null);
  assert.equal(parseDate(new Date("2025-08-25T00:00:00Z")), "2025-08-25");
});
test("tax code checks checksum and permits 12-digit identification", () => {
  assert.equal(validTaxCode("0106026495"), true);
  assert.equal(validTaxCode("0106026495-999"), true);
  assert.equal(validTaxCode("0106026496"), false);
  assert.equal(validTaxCode("012345678901"), true);
});

test("same order cannot refer to different original invoices", () => {
  const result = validateRows([
    { row: 2, values: line() },
    { row: 3, values: line({ relatedNumber: "790" }) },
  ]);
  assert.ok(
    result.errors.some((e) => e.row === 3 && e.field === "relatedNumber"),
  );
});
