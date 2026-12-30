import {
  json,
  requireSession,
  requireOrigin,
  fail,
} from "../../../../../lib/http.mjs";
import { sendNext, readCarriedJob, sealJob } from "../../../../../lib/jobs.mjs";
import { sessionSecret } from "../../../../../lib/auth.mjs";
import { submitInvoice } from "../../../../../lib/upstream.mjs";
export const runtime = "nodejs";
export const maxDuration = 60;
export async function POST(request, { params }) {
  try {
    requireOrigin(request);
    let input;
    try {
      input = await request.json();
    } catch {}
    if (input?.confirmed !== true)
      return json(
        { message: "Cần xác nhận dữ liệu trước khi tạo điều chỉnh." },
        400,
      );
    const session = await requireSession();
    const { id } = await params;
    const key = await sessionSecret();
    const carried = await readCarriedJob(session, id, input.jobToken, key);
    const job = await sendNext(session, id, submitInvoice, undefined, carried);
    return json({ job, jobToken: sealJob(job, session, key) });
  } catch (e) {
    return fail(e);
  }
}
