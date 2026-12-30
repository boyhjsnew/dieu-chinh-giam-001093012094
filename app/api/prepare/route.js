import {
  json,
  requireSession,
  requireOrigin,
  fail,
} from "../../../lib/http.mjs";
import { parseWorkbook, MAX_FILE_BYTES } from "../../../lib/excel.mjs";
import { createJob, sealJob } from "../../../lib/jobs.mjs";
import { sessionSecret } from "../../../lib/auth.mjs";
export const runtime = "nodejs";
export async function POST(request) {
  try {
    requireOrigin(request);
    const session = await requireSession();
    if (
      Number(request.headers.get("content-length")) >
      MAX_FILE_BYTES + 1024 * 1024
    )
      return json({ message: "File vượt quá 10 MB." }, 413);
    const form = await request.formData();
    const file = form.get("file");
    if (
      !file ||
      typeof file.arrayBuffer !== "function" ||
      !file.name.toLowerCase().endsWith(".xlsx")
    )
      return json({ message: "Vui lòng chọn file Excel .xlsx." }, 400);
    if (file.size > MAX_FILE_BYTES)
      return json({ message: "File vượt quá 10 MB." }, 413);
    let parsed;
    try {
      parsed = await parseWorkbook(Buffer.from(await file.arrayBuffer()));
    } catch (e) {
      return json({ message: e.message }, 400);
    }
    if (parsed.errors.length) return json({ validation: parsed }, 422);
    const job = await createJob(session, parsed.invoices, file.name);
    return json({
      job,
      jobToken: sealJob(job, session, await sessionSecret()),
      rowCount: parsed.rowCount,
    });
  } catch (e) {
    return fail(e);
  }
}
