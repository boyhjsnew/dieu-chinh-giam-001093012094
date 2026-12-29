import { json, requireSession, fail } from "../../../lib/http.mjs";
export async function GET() {
  try {
    const s = await requireSession();
    return json({
      user: { taxCode: s.taxCode, username: s.username, unit: s.unit },
    });
  } catch (e) {
    return fail(e);
  }
}
