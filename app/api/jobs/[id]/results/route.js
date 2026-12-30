import {
  requireSession,
  requireOrigin,
  download,
  fail,
} from "../../../../../lib/http.mjs";
import { loadJob, readCarriedJob } from "../../../../../lib/jobs.mjs";
import { sessionSecret } from "../../../../../lib/auth.mjs";
import { resultsWorkbook } from "../../../../../lib/excel.mjs";
export const runtime = "nodejs";
async function workbook(session, id, token) {
  const carried = await readCarriedJob(
    session,
    id,
    token,
    await sessionSecret(),
  );
  const job = await loadJob(session, id, undefined, carried);
  return download(await resultsWorkbook(job), "Ket_Qua_Dieu_Chinh.xlsx");
}
export async function GET(request, { params }) {
  try {
    const { id } = await params;
    return await workbook(
      await requireSession(),
      id,
      request.headers.get("x-job-token"),
    );
  } catch (e) {
    return fail(e);
  }
}
export async function POST(request, { params }) {
  try {
    requireOrigin(request);
    const { id } = await params;
    let input;
    try {
      input = await request.json();
    } catch {}
    return await workbook(await requireSession(), id, input?.jobToken);
  } catch (e) {
    return fail(e);
  }
}
