import { requireSession, download, fail } from "../../../../../lib/http.mjs";
import { getJob } from "../../../../../lib/jobs.mjs";
import { resultsWorkbook } from "../../../../../lib/excel.mjs";
export const runtime = "nodejs";
export async function GET(request, { params }) {
  try {
    const { id } = await params;
    const job = await getJob(await requireSession(), id);
    return download(await resultsWorkbook(job), "Ket_Qua_Dieu_Chinh.xlsx");
  } catch (e) {
    return fail(e);
  }
}
