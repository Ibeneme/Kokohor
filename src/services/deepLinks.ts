/**
 * Deep links: https://www.kokohorcircle.com/<path> (Universal Links / App
 * Links) and kokohor://<path> (custom scheme) both end up here.
 *
 *   /post/<id>   /p/<id>                 a post
 *   /r/<code>    /invite/<code>          a referral invite
 *   /referrals                           my referral code, status, history
 *   /family/join/<inviteCode>            join a family from an invite link
 *   /family/<id>                         a family / circle
 *   ?ref=<code> on any link              the sharer's referral code
 *   /family/<id>/<module>                a module inside it (see MODULE_ALIASES)
 *   /notes       /notes/<noteId>         Personal Notes (optionally one note)
 *   /safety-net  /safety-net/<vaultId>   Safety Net (optionally one vault)
 *   /calls                               calls & messages
 *
 * Keep the path list in step with app.json (android.intentFilters) and the
 * server's routes/kokohor/shareLinks.js (APP_LINK_PREFIXES).
 *
 * Two stages, because the first one runs before the app exists:
 *   1. `routeForIncomingLink` — pure string work, called from
 *      app/+native-intent.tsx. Posts go straight to their screen; anything
 *      that needs the signed-in user or the family list goes to /open.
 *   2. `resolveAppLink` — called by app/open.tsx once the store is ready.
 */
import AsyncStorage from "@react-native-async-storage/async-storage";
import type { Href } from "expo-router";
import {
  FamilyModuleKey,
  routeForModule,
} from "@/src/utils/familyModules";

const LINK_HOSTS = new Set(["www.kokohorcircle.com", "kokohorcircle.com"]);
const OPEN_PREFIXES = new Set([
  "r",
  "invite",
  "referrals",
  "family",
  "notes",
  "safety-net",
  "calls",
  "open",
]);
const PENDING_LINK_KEY = "kokohor:pendingLink";

/** "/a/b?x=1" from whatever the OS handed over, or null if it isn't ours. */
function appPathOf(raw: string): string | null {
  const input = String(raw || "").trim();
  if (!input) return null;
  const m = /^([a-z][a-z0-9+.-]*):\/\/([^/?#]*)([^?#]*)(\?[^#]*)?/i.exec(input);
  if (!m) return input.startsWith("/") ? input : `/${input}`;
  const scheme = m[1].toLowerCase();
  const host = m[2].toLowerCase();
  const rest = m[3] || "";
  const query = m[4] || "";
  if (scheme === "http" || scheme === "https") {
    return LINK_HOSTS.has(host) ? `${rest || "/"}${query}` : null;
  }
  if (scheme === "kokohor") {
    // kokohor://post/123 → host "post", rest "/123"
    return `/${host}${rest}${query}`;
  }
  return null; // dev-client and other schemes: leave to expo-router
}

/**
 * Stage 1. Returns the route to open, or null to leave the link untouched.
 */
export function routeForIncomingLink(raw: string): string | null {
  const path = appPathOf(raw);
  if (!path) return null;
  const [pathname] = path.split("?");
  const segments = pathname.split("/").filter(Boolean);
  const head = (segments[0] || "").toLowerCase();

  // A shared post carrying the sharer's referral code goes through /open so
  // the code is remembered before the post opens.
  if ((head === "post" || head === "p") && segments[1] && /[?&]ref=/.test(path)) {
    return `/open?to=${encodeURIComponent(path)}`;
  }
  if ((head === "post" || head === "p") && segments[1]) {
    return `/post/${encodeURIComponent(segments[1])}`;
  }
  // Already a resolver link (kokohor://open?to=/family/<id>): keep it.
  if (head === "open" && /[?&]to=/.test(path)) return path;
  if (OPEN_PREFIXES.has(head)) {
    return `/open?to=${encodeURIComponent(path)}`;
  }
  return null;
}

/** Remembered while the user signs in, then opened (app/_layout.tsx). */
export async function savePendingLink(to: string) {
  try {
    await AsyncStorage.setItem(
      PENDING_LINK_KEY,
      JSON.stringify({ to, at: Date.now() })
    );
  } catch {}
}

export async function consumePendingLink(): Promise<string | null> {
  try {
    const raw = await AsyncStorage.getItem(PENDING_LINK_KEY);
    if (!raw) return null;
    await AsyncStorage.removeItem(PENDING_LINK_KEY);
    const { to, at } = JSON.parse(raw);
    // A link from last week is not what the user is trying to open now.
    if (!to || Date.now() - Number(at) > 24 * 60 * 60 * 1000) return null;
    return String(to);
  } catch {
    return null;
  }
}

/** URL words → module keys. Old names keep working after the renames. */
const MODULE_ALIASES: Record<string, FamilyModuleKey> = {
  history: "history",
  "our-history": "history",
  "our-family-history": "history",
  village: "villageTraditions",
  traditions: "villageTraditions",
  tradition: "villageTraditions",
  "village-traditions": "villageTraditions",
  "our-village-traditions": "villageTraditions",
  "our-tradition": "villageTraditions",
  notes: "notes",
  "personal-notes": "notes",
  language: "language",
  "our-language": "language",
  heroes: "heroes",
  "family-heroes": "heroes",
  kings: "heroes",
  "kings-heroes-past": "heroes",
  tree: "tree",
  "family-tree": "tree",
  news: "news",
  tasks: "tasks",
  polls: "polls",
  donations: "donations",
  keydates: "keydates",
  "key-dates": "keydates",
  suggestions: "suggestions",
  reports: "reports",
  "safety-net": "safety",
  safety: "safety",
  invite: "invite",
};

export interface LinkContext {
  userId?: string;
  families: any[];
}

export type ResolvedLink =
  | { kind: "route"; href: Href }
  | { kind: "referral"; code: string }
  /** A family invite link: look the family up by its invite code. */
  | { kind: "familyInvite"; code: string }
  /** The family list is needed and has not loaded yet. */
  | { kind: "needsFamilies" };

const ownerIds = (family: any): string[] =>
  (Array.isArray(family?.owner) ? family.owner : [family?.owner])
    .filter(Boolean)
    .map((o: any) => String(o?._id || o));

/** Stage 2. `to` is the app path produced by stage 1 ("/family/<id>/heroes"). */
export function resolveAppLink(
  to: string,
  ctx: LinkContext,
  familiesLoaded: boolean
): ResolvedLink {
  const [pathname, query = ""] = String(to || "/").split("?");
  const seg = pathname.split("/").filter(Boolean).map(decodeURIComponent);
  const head = (seg[0] || "").toLowerCase();
  const home: ResolvedLink = { kind: "route", href: "/(tabs)/home" as Href };
  const param = (name: string) => {
    const m = new RegExp(`(?:^|&)${name}=([^&]*)`).exec(query);
    return m ? decodeURIComponent(m[1]) : "";
  };

  switch (head) {
    case "r":
    case "invite":
      return seg[1] ? { kind: "referral", code: seg[1] } : home;

    case "referrals":
      return { kind: "route", href: "/referrals" as Href };

    case "post":
    case "p":
      return seg[1]
        ? { kind: "route", href: { pathname: "/post/[id]", params: { id: seg[1] } } as Href }
        : home;

    case "family": {
      if ((seg[1] || "").toLowerCase() === "join") {
        return seg[2] ? { kind: "familyInvite", code: seg[2] } : home;
      }
      const id = seg[1];
      if (!id) return { kind: "route", href: "/(tabs)/families" as Href };
      const moduleWord = (seg[2] || "").toLowerCase();
      const familyPage: ResolvedLink = {
        kind: "route",
        href: { pathname: "/family/[id]", params: { id } } as Href,
      };
      if (!moduleWord) return familyPage;
      const key = MODULE_ALIASES[moduleWord];
      if (!key) return familyPage;
      const family = ctx.families.find((f) => String(f?._id) === id);
      if (!family) {
        // Not loaded yet → wait; loaded and absent → not a member, so the
        // family page (which offers "join") is the right place.
        return familiesLoaded ? familyPage : { kind: "needsFamilies" };
      }
      const isOwner = !!ctx.userId && ownerIds(family).includes(ctx.userId);
      return {
        kind: "route",
        href: routeForModule(key, family, isOwner, ctx.userId),
      };
    }

    case "notes":
      return {
        kind: "route",
        href: {
          pathname: "/(routers)/family/notes",
          params: {
            ...(seg[1] ? { noteId: seg[1] } : {}),
            ...(param("familyId") ? { familyId: param("familyId") } : {}),
          },
        } as Href,
      };

    case "safety-net":
      if (seg[1]) {
        return {
          kind: "route",
          href: {
            pathname: "/(routers)/family/safety-net-details",
            params: { id: seg[1] },
          } as Href,
        };
      }
      // The Safety Net lives inside a family; with one named, open it there.
      if (param("familyId")) {
        return resolveAppLink(
          `/family/${param("familyId")}/safety-net`,
          ctx,
          familiesLoaded
        );
      }
      return { kind: "route", href: "/(tabs)/families" as Href };

    case "calls":
      // Calls are started from a conversation; the inbox lists them all.
      return { kind: "route", href: "/(tabs)/inbox" as Href };

    default:
      return home;
  }
}

/** The `ref` referral code carried by a link, if any. */
export function referralCodeInLink(to: string): string | null {
  const query = String(to || "").split("?")[1] || "";
  const m = /(?:^|&)ref=([^&]*)/.exec(query);
  const code = m ? decodeURIComponent(m[1]).trim() : "";
  return code || null;
}
