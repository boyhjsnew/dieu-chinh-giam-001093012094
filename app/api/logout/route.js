import { cookies } from "next/headers";
import { COOKIE } from "../../../lib/auth.mjs";
import { json, requireOrigin, fail } from "../../../lib/http.mjs";
export async function POST(request) {
  try {
    requireOrigin(request);
    (await cookies()).delete(COOKIE);
    return json({ ok: true });
  } catch (e) {
    return fail(e);
  }
}
