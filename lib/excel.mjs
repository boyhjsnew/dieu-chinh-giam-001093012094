import ExcelJS from "exceljs";
import {
  invoiceKey,
  columns,
  labels,
  validateRows,
  MAX_ROWS,
} from "./invoices.mjs";
export const MAX_FILE_BYTES = 10 * 1024 * 1024;
function inspectZip(input) {
  const b = Buffer.from(input);
  if (b.length > MAX_FILE_BYTES) throw new Error("File Excel vượt quá 10 MB.");
  if (b.length < 22 || b.readUInt32LE(0) !== 0x04034b50)
    throw new Error("File không đúng định dạng Excel .xlsx (ZIP).");
  let end = -1;
  for (let i = b.length - 22; i >= Math.max(0, b.length - 65557); i--)
    if (b.readUInt32LE(i) === 0x06054b50) {
      end = i;
      break;
    }
  if (end < 0) throw new Error("File Excel không hợp lệ.");
  const count = b.readUInt16LE(end + 10),
    offset = b.readUInt32LE(end + 16);
  if (count > 1000 || count === 65535)
    throw new Error("File Excel có quá nhiều thành phần.");
  let cursor = offset,
    total = 0;
  for (let i = 0; i < count; i++) {
    if (cursor + 46 > b.length || b.readUInt32LE(cursor) !== 0x02014b50)
      throw new Error("File Excel hỏng.");
    if (b.readUInt16LE(cursor + 8) & 1)
      throw new Error("Không hỗ trợ Excel có mật khẩu.");
    total += b.readUInt32LE(cursor + 24);
    if (total > 100 * 1024 * 1024)
      throw new Error("Dung lượng Excel sau giải nén vượt 100 MB.");
    cursor +=
      46 +
      b.readUInt16LE(cursor + 28) +
      b.readUInt16LE(cursor + 30) +
      b.readUInt16LE(cursor + 32);
  }
}
const normalize = (text) =>
  String(text ?? "")
    .normalize("NFC")
    .trim()
    .toLowerCase();
export async function parseWorkbook(buffer) {
  inspectZip(buffer);
  const w = new ExcelJS.Workbook();
  try {
    await w.xlsx.load(buffer);
  } catch {
    throw new Error(
      "Không thể đọc file Excel. Vui lòng lưu lại dưới dạng .xlsx.",
    );
  }
  const sheet = w.worksheets.find((s) => s.name === "Điều chỉnh");
  if (!sheet)
    throw new Error(
      "Thiếu sheet Điều chỉnh. Vui lòng dùng đúng file mẫu và giữ nguyên tên sheet dữ liệu.",
    );
  if (sheet.rowCount > MAX_ROWS + 1)
    throw new Error(
      `Tối đa ${MAX_ROWS} dòng dữ liệu; hãy bỏ các dòng định dạng dư.`,
    );
  if (sheet.columnCount > 100)
    throw new Error("Tối đa 100 cột trong trang dữ liệu.");
  const lookup = new Map(
    columns.flatMap(([key, title]) => [
      [normalize(key), key],
      [normalize(title), key],
      [normalize(title.replace(" (*)", "")), key],
    ]),
  );
  for (const [key, apiField, ...oldTitles] of [
    ["buyerAddress", "inv_buyerAddressLine", "Địa chỉ người mua"],
    ["reference", "so_benh_an", "Mã tham chiếu"],
    ["relatedDate", "relatedInvoiceDate", "Ngày hóa đơn gốc"],
    [
      "relatedTemplate",
      "relatedTemplateCode",
      "Mẫu số HĐ",
      "Mẫu số hóa đơn gốc",
    ],
    [
      "relatedSerial",
      "relatedInvoiceSerial",
      "Ký hiệu HĐ liên quan",
      "Ký hiệu hóa đơn gốc",
    ],
    [
      "relatedNumber",
      "relatedInvoiceNumber",
      "Số HĐ liên quan",
      "Số hóa đơn gốc",
    ],
    ["reason", "ghi_chu", "Lý do điều chỉnh"],
  ]) {
    lookup.set(normalize(apiField), key);
    for (const title of oldTitles) {
      lookup.set(normalize(title), key);
      lookup.set(normalize(title + " (*)"), key);
    }
  }
  const mapping = new Map();
  sheet.getRow(1).eachCell((cell, index) => {
    const key = lookup.get(normalize(cell.text));
    if (key) {
      if (mapping.has(key)) throw new Error(`Trùng cột ${labels[key]}.`);
      mapping.set(key, index);
    }
  });
  for (const [key, title] of columns.filter(([, label]) =>
    label.endsWith("(*)"),
  ))
    if (!mapping.has(key))
      throw new Error(`Thiếu cột ${title}. Vui lòng dùng file mẫu.`);
  const identifierErrors = [];
  const identifiers = new Set([
    "buyerTax",
    "buyerBank",
    "reference",
    "itemCode",
    "relatedNumber",
    "relatedTemplate",
  ]);
  const rows = [];
  sheet.eachRow((row, number) => {
    if (number === 1) return;
    let hasValues = false;
    const values = {};
    for (const [key, index] of mapping) values[key] = row.getCell(index).value;
    for (const [key, value] of Object.entries(values)) {
      if (typeof value === "number" && identifiers.has(key))
        identifierErrors.push({
          row: number,
          group: invoiceKey(values),
          field: key,
          message:
            "Mã định danh phải nhập dạng Text để giữ số 0 đầu. Hãy đổi định dạng ô và nhập lại giá trị.",
        });
      if (value !== null && value !== undefined && value !== "")
        hasValues = true;
    }
    if (hasValues) rows.push({ row: number, values });
  });
  const parsed = validateRows(rows);
  parsed.errors.push(...identifierErrors);
  return parsed;
}
function styleSheet(sheet) {
  sheet.getRow(1).height = 48;
  sheet.getRow(1).eachCell((cell) => {
    cell.fill = {
      type: "pattern",
      pattern: "solid",
      fgColor: { argb: "FF124A8A" },
    };
    cell.font = { bold: true, color: { argb: "FFFFFFFF" }, size: 11 };
    cell.alignment = { wrapText: true, vertical: "middle" };
  });
  sheet.views = [{ state: "frozen", ySplit: 1 }];
  sheet.autoFilter = {
    from: { row: 1, column: 1 },
    to: { row: 1, column: sheet.columnCount },
  };
}
function setupData(sheet) {
  sheet.addRow(columns.map(([, title]) => title));
  columns.forEach(([key], index) => {
    sheet.getColumn(index + 1).width = [
      "buyerAddress",
      "itemName",
      "reason",
    ].includes(key)
      ? 35
      : 24;
    if (
      ![
        "quantity",
        "price",
        "discountPercent",
        "discount",
        "beforeTax",
        "taxRate",
        "taxAmount",
        "total",
        "nature",
      ].includes(key)
    )
      sheet.getColumn(index + 1).numFmt = "@";
  });
  styleSheet(sheet);
}
export async function templateWorkbook() {
  const w = new ExcelJS.Workbook();
  w.creator = "M-invoice";
  setupData(w.addWorksheet("Điều chỉnh"));
  const example = w.addWorksheet("Ví dụ (không gửi)");
  setupData(example);
  const common = {
    series: "1C25MMP",
    date: "25/08/2025",
    buyerName: "Nguyễn Văn A (ví dụ)",
    buyerLegal: "CÔNG TY M-INVOICE (ví dụ)",
    buyerTax: "0106026495-999",
    buyerAddress: "Giáp Bát, Hoàng Mai, Hà Nội",
    buyerEmail: "example@example.com",
    buyerBank: "100003131",
    buyerBankName: "Ngân hàng ACB",
    payment: "TM/CK",
    reference: "A123DE64",
    relatedDate: "01/08/2024",
    relatedTemplate: "1",
    relatedSerial: "C25TMM",
    relatedNumber: "789",
    reason: "Sai thông tin số lượng hàng hóa",
    unit: "Phần",
    discountPercent: 0,
    discount: 0,
    taxRate: 8,
    nature: 1,
  };
  for (const item of [
    {
      itemCode: "HH001",
      itemName: "Hàng hóa 001",
      quantity: 1,
      price: 120000,
      beforeTax: 120000,
      taxAmount: 9600,
      total: 129600,
    },
    {
      itemCode: "HH002",
      itemName: "Hàng hóa 002",
      quantity: 2,
      price: 245000,
      beforeTax: 490000,
      taxAmount: 39200,
      total: 529200,
    },
  ])
    example.addRow(columns.map(([key]) => ({ ...common, ...item })[key] ?? ""));
  const help = w.addWorksheet("Hướng dẫn");
  help.columns = [{ width: 28 }, { width: 110 }];
  help.addRows([
    ["Nội dung", "Cách nhập"],
    [
      "Trang dữ liệu",
      "Nhập dữ liệu thật ở sheet Điều chỉnh. Sheet ví dụ không được gửi.",
    ],
    [
      "Một dòng / mặt hàng",
      "Các dòng cùng số đơn hàng (cột K) được gom thành một hóa đơn. Dùng số đơn hàng khác nhau cho các hóa đơn riêng. Lặp đầy đủ thông tin đầu phiếu và hóa đơn gốc trên mọi dòng.",
    ],
    [
      "Trường bắt buộc",
      "Các cột (*) và tên người mua hoặc tên đơn vị. Không yêu cầu ID hóa đơn gốc.",
    ],
    [
      "Ngày tháng",
      "Dùng dd/mm/yyyy, yyyy-mm-dd hoặc ô ngày Excel; không dùng công thức.",
    ],
    [
      "MST, số hóa đơn",
      "Nhập dạng Text để giữ số 0 đầu. MST 10/13 số kiểm tra checksum; số định danh 12 số chỉ kiểm tra định dạng.",
    ],
    [
      "Email",
      "Tùy chọn. Chỉ kiểm tra định dạng một email, không xác minh được hộp thư tồn tại.",
    ],
    [
      "Tiền và số lượng",
      "Nhập ô Number. Dùng dấu âm khi giảm. Không nhập số dưới dạng chuỗi có dấu phân cách hàng nghìn.",
    ],
    [
      "Đối chiếu tiền",
      "Trước thuế = SL × đơn giá − chiết khấu; tổng = trước thuế + thuế. Dung sai 1 đồng mỗi dòng.",
    ],
    [
      "Thuế suất",
      "0, 5, 8, 10; -1 KCT; -2 KKKNT; -3 khác. -1/-2 tiền thuế = 0.",
    ],
    ["Tính chất hàng hóa", "Mặc định 1. Giá trị 1–4 theo nghiệp vụ hóa đơn."],
    [
      "Thông tin hóa đơn gốc",
      "Điền đầy đủ ngày, mẫu số, ký hiệu, số hóa đơn. Hệ thống tự gửi tính chất 2 (điều chỉnh). Loại hóa đơn luôn là 1 (hóa đơn điện tử NĐ123, NĐ70).",
    ],
    ["Tổng đầu phiếu", "Tool cộng từ các dòng hàng; tiền tệ VND, tỷ giá 1."],
    ["Giới hạn", "10 MB, 10.000 dòng, 1.000 hóa đơn/lần. Chỉ dùng .xlsx."],
    [
      "Sau khi gửi",
      "Thành công không gửi lại. Chưa rõ kết quả: kiểm tra trên phần mềm hóa đơn trước khi xử lý tiếp.",
    ],
    ["Trạng thái", "Tool gọi API Điều chỉnh, không tự gọi API ký/phát hành."],
  ]);
  styleSheet(help);
  help.eachRow((row) => (row.alignment = { wrapText: true, vertical: "top" }));
  return Buffer.from(await w.xlsx.writeBuffer());
}
export async function resultsWorkbook(job) {
  const w = new ExcelJS.Workbook();
  const s = w.addWorksheet("Kết quả");
  s.addRow([
    "Số đơn hàng",
    "Dòng Excel",
    "Ký hiệu điều chỉnh",
    ...[labels.relatedTemplate, labels.relatedSerial, labels.relatedNumber].map(
      (title) => title.replace(" (*)", ""),
    ),
    "Trạng thái",
    "Mã trả về",
    "Thông báo API",
    "ID hóa đơn tạo",
    "Cập nhật",
  ]);
  for (const item of job.invoices)
    s.addRow([
      item.payload.so_benh_an || "",
      item.rows.join(", "),
      item.payload.inv_invoiceSeries,
      item.payload.relatedTemplateCode,
      item.payload.relatedInvoiceSerial,
      item.payload.relatedInvoiceNumber,
      item.status,
      item.code || "",
      item.message || "",
      item.invoiceId || "",
      item.updatedAt || "",
    ]);
  s.columns.forEach((c) => (c.width = 25));
  s.getColumn(7).width = 75;
  styleSheet(s);
  return Buffer.from(await w.xlsx.writeBuffer());
}
