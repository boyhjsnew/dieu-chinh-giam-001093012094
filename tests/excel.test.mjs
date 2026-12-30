import test from "node:test";
import assert from "node:assert/strict";
import ExcelJS from "exceljs";
import { templateWorkbook, parseWorkbook } from "../lib/excel.mjs";
async function exampleBuffer() {
  const w = new ExcelJS.Workbook();
  await w.xlsx.load(await templateWorkbook());
  const data = w.getWorksheet(1);
  w.getWorksheet(2).eachRow((row, n) => {
    if (n > 1) data.addRow(row.values.slice(1));
  });
  return w.xlsx.writeBuffer();
}
test("downloadable sample parses to one invoice, two items and expected sum", async () => {
  const b = await exampleBuffer();
  const r = await parseWorkbook(b);
  assert.deepEqual(r.errors, []);
  assert.equal(r.invoices.length, 1);
  assert.equal(r.invoices[0].payload.details[0].data.length, 2);
  assert.equal(r.invoices[0].payload.inv_TotalAmount, 658800);
});
test("formula cells report source row/field and never run", async () => {
  const b = await exampleBuffer();
  const w = new ExcelJS.Workbook();
  await w.xlsx.load(b);
  w.getWorksheet(1).getCell("AA2").value = { formula: "SUM(1,2)", result: 3 };
  const r = await parseWorkbook(await w.xlsx.writeBuffer());
  assert.ok(r.errors.some((e) => e.row === 2 && e.field === "total"));
});
test("rejects malformed zip before parsing", async () => {
  await assert.rejects(
    () => parseWorkbook(Buffer.from("not a workbook")),
    /Excel|xlsx|ZIP/,
  );
});
test("rejects missing required headers", async () => {
  const w = new ExcelJS.Workbook();
  w.addWorksheet("Điều chỉnh").addRow(["hello"]);
  await assert.rejects(
    async () => parseWorkbook(await w.xlsx.writeBuffer()),
    /cột/,
  );
});

test("download template starts blank; examples cannot be submitted accidentally", async () => {
  const r = await parseWorkbook(await templateWorkbook());
  assert.equal(r.invoices.length, 0);
  assert.ok(r.errors.length > 0);
});
test("never parses the example sheet when data worksheet was deleted", async () => {
  const w = new ExcelJS.Workbook();
  await w.xlsx.load(await templateWorkbook());
  w.removeWorksheet(w.getWorksheet(1).id);
  await assert.rejects(
    async () => parseWorkbook(await w.xlsx.writeBuffer()),
    /Điều chỉnh/,
  );
});
test("numeric K, M and O accept mixed text and numbers and keep displayed zeros", async () => {
  const w = new ExcelJS.Workbook();
  await w.xlsx.load(await exampleBuffer());
  const s = w.getWorksheet(1);
  s.getCell("K2").value = 123;
  s.getCell("K2").style = { numFmt: "00000" };
  s.getCell("K3").value = "00123";
  s.getCell("M2").value = 1;
  s.getCell("O2").value = 789;
  s.getCell("O2").style = { numFmt: "00000000" };
  s.getCell("O3").value = "00000789";
  s.getRow(4).values = s.getRow(2).values;
  s.getCell("K4").value = 456;
  const r = await parseWorkbook(await w.xlsx.writeBuffer());
  assert.deepEqual(r.errors, []);
  assert.deepEqual(
    r.invoices.map((i) => i.rows),
    [[2, 3], [4]],
  );
  assert.deepEqual(
    r.invoices.map(({ payload: p }) => [
      p.so_benh_an,
      p.relatedTemplateCode,
      p.relatedInvoiceNumber,
    ]),
    [
      ["00123", "1", "00000789"],
      ["456", "1", "789"],
    ],
  );
});

test("adjustment headers follow the wiki and previous templates produce the same payload", async () => {
  const buffer = await exampleBuffer();
  const w = new ExcelJS.Workbook();
  await w.xlsx.load(buffer);
  for (const sheet of w.worksheets.slice(0, 2)) {
    assert.deepEqual(sheet.getRow(1).values.slice(12, 17), [
      "Ngày hóa đơn bị điều chỉnh (*)",
      "Mẫu số ký hiệu hóa đơn bị điều chỉnh (*)",
      "Ký hiệu hóa đơn bị điều chỉnh (*)",
      "Số hóa đơn bị điều chỉnh (*)",
      "Lý do sai sót (*)",
    ]);
  }
  assert.equal(
    (await parseWorkbook(buffer)).invoices[0].payload.relatedInvoiceProperty,
    2,
  );
  w.getWorksheet(1).spliceColumns(
    12,
    0,
    ["Tính chất hóa đơn gốc", 1, 2],
    ["Loại hóa đơn gốc", 3, 4],
  );
  const old = [
    "Tính chất hóa đơn gốc",
    "Loại hóa đơn gốc",
    "Ngày hóa đơn gốc (*)",
    "Mẫu số HĐ (*)",
    "Ký hiệu HĐ liên quan (*)",
    "Số HĐ liên quan (*)",
    "Lý do điều chỉnh (*)",
  ];
  old.forEach((title, index) => {
    w.getWorksheet(1).getCell(1, 12 + index).value = title;
  });
  assert.deepEqual(
    await parseWorkbook(await w.xlsx.writeBuffer()),
    await parseWorkbook(buffer),
  );
});

test("column K groups nonadjacent lines by order and preserves leading zeros", async () => {
  const w = new ExcelJS.Workbook();
  await w.xlsx.load(await exampleBuffer());
  const sheet = w.getWorksheet(1);
  assert.equal(sheet.getCell("K1").text, "Số đơn hàng (*)");
  sheet.getCell("K2").value = "001";
  sheet.getCell("K3").value = "002";
  sheet.addRow(sheet.getRow(2).values.slice(1));
  const parsed = await parseWorkbook(await w.xlsx.writeBuffer());
  assert.deepEqual(parsed.errors, []);
  assert.deepEqual(
    parsed.invoices.map((i) => [i.payload.so_benh_an, i.rows]),
    [
      ["001", [2, 4]],
      ["002", [3]],
    ],
  );
  sheet.getCell("K1").value = "Mã tham chiếu";
  assert.deepEqual(await parseWorkbook(await w.xlsx.writeBuffer()), parsed);
  sheet.getCell("K2").value = null;
  const invalid = await parseWorkbook(await w.xlsx.writeBuffer());
  assert.ok(invalid.errors.some((e) => e.field === "reference" && e.row === 2));
});

test("buyer address is optional and old headers still import addresses", async () => {
  const w = new ExcelJS.Workbook();
  await w.xlsx.load(await exampleBuffer());
  const sheet = w.getWorksheet(1);
  assert.equal(sheet.getCell("F1").text, "Địa chỉ người mua");
  for (const address of [null, "Hà Nội"]) {
    if (address) sheet.getCell("F1").value = "Địa chỉ người mua (*)";
    for (const row of [2, 3]) sheet.getCell("F" + row).value = address;
    const parsed = await parseWorkbook(await w.xlsx.writeBuffer());
    assert.deepEqual(parsed.errors, []);
    assert.equal(
      parsed.invoices[0].payload.inv_buyerAddressLine,
      address ?? "",
    );
  }
});

test("numeric buyer tax, bank account and item codes are accepted", async () => {
  const w = new ExcelJS.Workbook();
  await w.xlsx.load(await exampleBuffer());
  const s = w.getWorksheet(1);
  for (const row of [2, 3]) {
    s.getCell("E" + row).value = 106026495;
    s.getCell("E" + row).style = { numFmt: "0000000000" };
    s.getCell("H" + row).value = 123456;
    s.getCell("Q" + row).value = 42;
  }
  const r = await parseWorkbook(await w.xlsx.writeBuffer());
  assert.deepEqual(r.errors, []);
  const p = r.invoices[0].payload;
  assert.equal(p.inv_buyerTaxCode, "0106026495");
  assert.equal(p.inv_buyerBankAccount, "123456");
  assert.equal(p.details[0].data[0].inv_itemCode, "42");
});
