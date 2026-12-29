import { json, requireSession, fail } from "../../../../lib/http.mjs";
import { latestJob } from "../../../../lib/jobs.mjs";
export async function GET() {
  try {
    return json({ job: await latestJob(await requireSession()) });
  } catch (e) {
    return fail(e);
  }
}
