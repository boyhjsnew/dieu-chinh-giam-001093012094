import {
  json,
  requireSession,
  requireOrigin,
  fail,
} from "../../../../../lib/http.mjs";
import { sendNext } from "../../../../../lib/jobs.mjs";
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
    return json({ job: await sendNext(session, id, submitInvoice) });
  } catch (e) {
    return fail(e);
  }
}
