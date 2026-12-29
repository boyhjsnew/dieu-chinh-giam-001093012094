import { json, requireSession, fail } from "../../../../lib/http.mjs";
import { getJob } from "../../../../lib/jobs.mjs";
export async function GET(request, { params }) {
  try {
    const { id } = await params;
    return json({ job: await getJob(await requireSession(), id) });
  } catch (e) {
    return fail(e);
  }
}
