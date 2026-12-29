import { requireSession, download, fail } from "../../../lib/http.mjs";
import { templateWorkbook } from "../../../lib/excel.mjs";
export const runtime = "nodejs";
export async function GET() {
  try {
    await requireSession();
    return download(
      await templateWorkbook(),
      "Mau_Dieu_Chinh_He_Thong_Khac.xlsx",
    );
  } catch (e) {
    return fail(e);
  }
}
