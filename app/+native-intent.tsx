import { routeForIncomingLink } from "@/src/services/deepLinks";

/**
 * Every link that opens the app passes through here first — cold start
 * (`initial: true`) and while running — for both
 * https://www.kokohorcircle.com/... and kokohor://...
 *
 * Without this file expo-router tried to match the web path to a screen
 * file directly, so only /post/<id> (which happens to have a matching file)
 * ever worked; /r/<code>, /family/<id>/heroes, /notes/<id> and the rest
 * landed on "Unmatched route".
 *
 * This runs outside React (no store, no auth) and must never throw.
 */
export function redirectSystemPath({
  path,
}: {
  path: string;
  initial: boolean;
}): string {
  try {
    return routeForIncomingLink(path) ?? path;
  } catch {
    return "/";
  }
}
