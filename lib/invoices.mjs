export const MAX_ROWS = 10000;
export const MAX_INVOICES = 1000;
export const columns = [
  ["series", "Ký hiệu điều chỉnh (*)"],
  ["date", "Ngày điều chỉnh (*)"],
  ["buyerName", "Tên người mua"],
  ["buyerLegal", "Tên đơn vị"],
  ["buyerTax", "MST người mua"],
  ["buyerAddress", "Địa chỉ người mua"],
  ["buyerEmail", "Email người mua"],
  ["buyerBank", "Tài khoản ngân hàng"],
  ["buyerBankName", "Tên ngân hàng"],
  ["payment", "Hình thức thanh toán"],
  ["reference", "Số đơn hàng (*)"],
  ["relatedDate", "Ngày hóa đơn bị điều chỉnh (*)"],
  ["relatedTemplate", "Mẫu số ký hiệu hóa đơn bị điều chỉnh (*)"],
  ["relatedSerial", "Ký hiệu hóa đơn bị điều chỉnh (*)"],
  ["relatedNumber", "Số hóa đơn bị điều chỉnh (*)"],
  ["reason", "Lý do sai sót (*)"],
  ["itemCode", "Mã hàng"],
  ["itemName", "Tên hàng (*)"],
  ["unit", "Đơn vị tính"],
  ["quantity", "Số lượng (*)"],
  ["price", "Đơn giá (*)"],
  ["discountPercent", "Tỷ lệ chiết khấu"],
  ["discount", "Tiền chiết khấu"],
  ["beforeTax", "Tiền trước thuế (*)"],
  ["taxRate", "Thuế suất (*)"],
  ["taxAmount", "Tiền thuế (*)"],
  ["total", "Tổng tiền (*)"],
  ["nature", "Tính chất hàng hóa"],
];
export const labels = Object.fromEntries(columns);
const headerFields = columns
  .slice(
    0,
    columns.findIndex(([key]) => key === "itemCode"),
  )
  .map(([key]) => key);
const numericFields = [
  "quantity",
  "price",
  "discountPercent",
  "discount",
  "beforeTax",
  "taxRate",
  "taxAmount",
  "total",
  "nature",
];
const required = [
  "reference",
  "series",
  "date",
  "relatedDate",
  "relatedTemplate",
  "relatedSerial",
  "relatedNumber",
  "reason",
  "itemName",
  "quantity",
  "price",
  "beforeTax",
  "taxRate",
  "taxAmount",
  "total",
];
export function parseDate(value) {
  if (value instanceof Date)
    return Number.isNaN(+value) ? null : value.toISOString().slice(0, 10);
  if (typeof value === "number") {
    if (value < 1 || value > 2958465) return null;
    return new Date(Date.UTC(1899, 11, 30) + Math.floor(value) * 86400000)
      .toISOString()
      .slice(0, 10);
  }
  const text = String(value ?? "").trim();
  let y, m, d;
  let match;
  if ((match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(text))) [, y, m, d] = match;
  else if ((match = /^(\d{1,2})[/-](\d{1,2})[/-](\d{4})$/.exec(text)))
    [, d, m, y] = match;
  else return null;
  const dt = new Date(Date.UTC(+y, +m - 1, +d));
  return dt.getUTCFullYear() === +y &&
    dt.getUTCMonth() === +m - 1 &&
    dt.getUTCDate() === +d
    ? dt.toISOString().slice(0, 10)
    : null;
}
export function validTaxCode(value) {
  const text = String(value ?? "").trim();
  if (/^\d{12}$/.test(text)) return true;
  if (!/^\d{10}(-?\d{3})?$/.test(text)) return false;
  const digits = text.replace("-", "");
  const weights = [31, 29, 23, 19, 17, 13, 7, 5, 3];
  const check =
    10 - (weights.reduce((s, w, i) => s + w * Number(digits[i]), 0) % 11);
  return (
    check === Number(digits[9]) &&
    (!(digits.length === 13) || digits.slice(10) !== "000")
  );
}
const clean = (v) =>
  String(v ?? "")
    .replace(/\u00a0/g, " ")
    .trim();
const empty = (v) => v === undefined || v === null || v === "";
const round = (v) => Math.round((v + Number.EPSILON) * 100) / 100;
export function invoiceKey(v) {
  return typeof v.reference === "string" || typeof v.reference === "number"
    ? clean(v.reference)
    : "";
}
export function validateRows(sourceRows) {
  const errors = [];
  const groups = new Map();
  if (!sourceRows.length)
    return {
      invoices: [],
      errors: [
        { row: 1, group: "", field: "file", message: "File không có dữ liệu." },
      ],
      rowCount: 0,
    };
  if (sourceRows.length > MAX_ROWS)
    return {
      invoices: [],
      errors: [
        {
          row: 1,
          group: "",
          field: "file",
          message: `Tối đa ${MAX_ROWS} dòng mỗi file.`,
        },
      ],
      rowCount: sourceRows.length,
    };
  for (const source of sourceRows) {
    const v = { ...source.values };
    const row = source.row;
    const group = invoiceKey(v);
    const add = (field, message) => errors.push({ row, group, field, message });
    for (const [key] of columns) {
      if (v[key] && typeof v[key] === "object" && !(v[key] instanceof Date)) {
        add(
          key,
          "Không hỗ trợ công thức, liên kết hoặc đối tượng Excel. Hãy dán giá trị thuần.",
        );
        v[key] = "";
      }
      if (typeof v[key] === "string") v[key] = clean(v[key]);
    }
    for (const key of required) if (empty(v[key])) add(key, "Bắt buộc nhập.");
    if (!clean(v.buyerName) && !clean(v.buyerLegal))
      add("buyerName", "Cần tên người mua hoặc tên đơn vị.");
    for (const key of ["date", "relatedDate"]) {
      const date = parseDate(v[key]);
      if (!date)
        add(key, "Ngày không hợp lệ. Dùng dd/mm/yyyy hoặc yyyy-mm-dd.");
      v[key] = date;
    }
    if (v.relatedDate && v.date && v.relatedDate > v.date)
      add("relatedDate", "Ngày hóa đơn gốc không được sau ngày điều chỉnh.");
    if (v.buyerTax && !validTaxCode(v.buyerTax))
      add(
        "buyerTax",
        "MST không đúng định dạng hoặc sai số kiểm tra (10/13 số); số định danh phải đủ 12 số.",
      );
    if (
      v.buyerEmail &&
      (!/^[^\s@,;]+@[^\s@,;]+\.[^\s@,;]+$/.test(v.buyerEmail) ||
        v.buyerEmail.length > 254)
    )
      add(
        "buyerEmail",
        "Email không đúng định dạng. Chỉ nhập một địa chỉ email.",
      );
    if (v.series && !/^[12][A-Z0-9]{6}$/i.test(v.series))
      add(
        "series",
        "Ký hiệu phải có 7 ký tự, bắt đầu bằng 1 hoặc 2 (ví dụ 1C25MMP).",
      );
    if (v.relatedSerial && !/^[A-Z0-9]{6}$/i.test(v.relatedSerial))
      add("relatedSerial", "Ký hiệu gốc gồm 6 ký tự (ví dụ C25TMM).");
    if (v.relatedTemplate && !/^[1-6]$/.test(String(v.relatedTemplate)))
      add("relatedTemplate", "Mẫu số hóa đơn gốc từ 1 đến 6.");
    if (!empty(v.relatedNumber) && !/^\d{1,8}$/.test(String(v.relatedNumber)))
      add("relatedNumber", "Số hóa đơn gốc cần từ 1 đến 8 chữ số.");
    const defaults = {
      discount: 0,
      discountPercent: 0,
      nature: 1,
    };
    for (const key of numericFields) {
      if (empty(v[key]) && key in defaults) v[key] = defaults[key];
      if (empty(v[key])) continue;
      // Excel numeric cells or unambiguous decimal strings only; never guess separators.
      if (
        (typeof v[key] !== "number" &&
          !/^-?\d+(\.\d+)?$/.test(String(v[key]))) ||
        !Number.isFinite(Number(v[key])) ||
        Math.abs(Number(v[key])) > 1e15
      ) {
        add(
          key,
          "Phải là số; nhập ô số Excel, không chèn dấu phân cách hàng nghìn.",
        );
        v[key] = NaN;
      } else v[key] = Number(v[key]);
    }
    if (![0, 5, 8, 10, -1, -2, -3].includes(v.taxRate))
      add(
        "taxRate",
        "Thuế suất hỗ trợ: 0, 5, 8, 10, -1 (KCT), -2 (KKKNT), -3 (khác).",
      );
    if (![1, 2, 3, 4].includes(v.nature))
      add("nature", "Tính chất hàng hóa từ 1 đến 4.");
    if (!(v.discountPercent >= 0 && v.discountPercent <= 100))
      add("discountPercent", "Tỷ lệ chiết khấu từ 0 đến 100.");
    if (
      Number.isFinite(v.beforeTax) &&
      Number.isFinite(v.taxAmount) &&
      Number.isFinite(v.total) &&
      Math.abs(v.beforeTax + v.taxAmount - v.total) > 1
    )
      add(
        "total",
        "Tổng tiền không khớp tiền trước thuế + tiền thuế (sai lệch tối đa 1 đồng).",
      );
    if (
      Number.isFinite(v.quantity) &&
      Number.isFinite(v.price) &&
      Number.isFinite(v.discount) &&
      Number.isFinite(v.beforeTax) &&
      Math.abs(v.quantity * v.price - v.discount - v.beforeTax) > 1
    )
      add(
        "beforeTax",
        "Tiền trước thuế không khớp số lượng × đơn giá − tiền chiết khấu.",
      );
    if (
      v.taxRate >= 0 &&
      Number.isFinite(v.beforeTax) &&
      Number.isFinite(v.taxAmount) &&
      Math.abs((v.beforeTax * v.taxRate) / 100 - v.taxAmount) > 1
    )
      add("taxAmount", "Tiền thuế không khớp tiền trước thuế × thuế suất.");
    if ([-1, -2].includes(v.taxRate) && v.taxAmount !== 0)
      add("taxAmount", "Hàng KCT/KKKNT phải có tiền thuế bằng 0.");
    for (const key of [
      "relatedNumber",
      "relatedTemplate",
      "buyerTax",
      "buyerBank",
      "itemCode",
      "reference",
    ])
      v[key] = clean(v[key]);
    for (const key of [
      "series",
      "buyerName",
      "buyerLegal",
      "buyerAddress",
      "buyerEmail",
      "reason",
      "itemName",
    ])
      if (clean(v[key]).length > 1000)
        add(key, "Nội dung quá dài (tối đa 1.000 ký tự).");
    if (!group) continue;
    if (!groups.has(group))
      groups.set(group, { header: v, rows: [], lines: [] });
    const g = groups.get(group);
    for (const key of headerFields)
      if (String(g.header[key] ?? "") !== String(v[key] ?? ""))
        add(
          key,
          "Thông tin đầu phiếu không đồng nhất trên các dòng của cùng số đơn hàng.",
        );
    g.rows.push(row);
    g.lines.push(v);
  }
  const invoices = [];
  for (const [group, g] of groups) {
    const v = g.header;
    const data = g.lines.map((l, index) => ({
      tchat: l.nature,
      stt_rec0: index + 1,
      inv_itemCode: clean(l.itemCode),
      inv_itemName: l.itemName,
      inv_unitCode: clean(l.unit),
      inv_quantity: l.quantity,
      inv_unitPrice: l.price,
      inv_discountPercentage: l.discountPercent,
      inv_discountAmount: l.discount,
      inv_TotalAmountWithoutVat: l.beforeTax,
      ma_thue: l.taxRate,
      inv_vatAmount: l.taxAmount,
      inv_TotalAmount: l.total,
    }));
    const sum = (field) => round(data.reduce((s, l) => s + l[field], 0));
    invoices.push({
      group,
      rows: g.rows,
      payload: {
        isOtherSystem: true,
        inv_invoiceSeries: v.series,
        inv_invoiceIssuedDate: v.date,
        inv_currencyCode: "VND",
        inv_exchangeRate: 1,
        so_benh_an: group,
        inv_buyerDisplayName: clean(v.buyerName),
        inv_buyerLegalName: clean(v.buyerLegal),
        inv_buyerTaxCode: clean(v.buyerTax),
        inv_buyerAddressLine: clean(v.buyerAddress),
        inv_buyerEmail: clean(v.buyerEmail),
        inv_buyerBankAccount: clean(v.buyerBank),
        inv_buyerBankName: clean(v.buyerBankName),
        inv_paymentMethodName: clean(v.payment) || "TM/CK",
        inv_discountAmount: sum("inv_discountAmount"),
        inv_TotalAmountWithoutVat: sum("inv_TotalAmountWithoutVat"),
        inv_vatAmount: sum("inv_vatAmount"),
        inv_TotalAmount: sum("inv_TotalAmount"),
        relatedInvoiceProperty: 2,
        relatedInvoiceType: 1,
        relatedInvoiceDate: v.relatedDate,
        relatedTemplateCode: clean(v.relatedTemplate),
        relatedInvoiceSerial: clean(v.relatedSerial),
        relatedInvoiceNumber: clean(v.relatedNumber),
        ghi_chu: clean(v.reason),
        details: [{ data }],
      },
    });
  }
  if (invoices.length > MAX_INVOICES)
    errors.push({
      row: 1,
      group: "",
      field: "file",
      message: `Tối đa ${MAX_INVOICES} hóa đơn/lần.`,
    });
  return { invoices, errors, rowCount: sourceRows.length };
}
