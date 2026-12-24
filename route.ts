import { requireUser } from "@/server/auth";
import { body, route } from "@/server/http";
import { buy, loadMe } from "@/server/profile";

export const POST = route(async (req) => {
  const u = await requireUser();
  const b = await body(req);
  await buy(u.id, String(b.item ?? ""));
  return loadMe(u);
});
