import { json, requireSession, fail } from "../../../../lib/http.mjs";
import { latestJob, sealJob } from "../../../../lib/jobs.mjs";
import { sessionSecret } from "../../../../lib/auth.mjs";
export const runtime = "nodejs";
export async function GET() {
  try {
    const session = await requireSession();
    const job = await latestJob(session);
    return json({
      job,
      jobToken: job ? sealJob(job, session, await sessionSecret()) : null,
    });
  } catch (e) {
    return fail(e);
  }
}
