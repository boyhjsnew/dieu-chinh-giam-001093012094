import {
  json,
  requireSession,
  requireOrigin,
  fail,
} from "../../../../lib/http.mjs";
import { loadJob, readCarriedJob, sealJob } from "../../../../lib/jobs.mjs";
import { sessionSecret } from "../../../../lib/auth.mjs";
export const runtime = "nodejs";
async function respond(session, id, token) {
  const key = await sessionSecret();
  const carried = await readCarriedJob(session, id, token, key);
  const job = await loadJob(session, id, undefined, carried);
  return json({ job, jobToken: sealJob(job, session, key) });
}
export async function GET(request, { params }) {
  try {
    const { id } = await params;
    return await respond(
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
    return await respond(await requireSession(), id, input?.jobToken);
  } catch (e) {
    return fail(e);
  }
}
