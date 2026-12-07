import { resolveCountry } from "~/lib/country.server";
import { getCurrentUserId } from "~/lib/session";
import type { Viewer } from "./access";

export async function readViewer(request: Request): Promise<Viewer> {
  const [userId, country] = await Promise.all([
    getCurrentUserId(request),
    resolveCountry(request),
  ]);
  return { userId, country };
}
