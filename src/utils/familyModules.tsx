import React from "react";
import {
  UserPlus,
  FileText,
  ClipboardList,
  Calendar,
  BarChart3,
  MessageSquare,
  GitGraph,
  History,
  MapPin,
  ShieldCheck,
  BookOpen,
  Heart,
  StickyNote,
  Crown,
  Landmark,
} from "lucide-react-native";
import type { Href } from "expo-router";

/**
 * Single source of truth for a family's modules ("Circle Modules" on the
 * family page and the module tray in Family Chat), their icons, which
 * family types get which modules, and how to navigate to each one.
 *
 * Also maps Family Chat "activity" cards (server: utils/kokohor/familyActivity.js)
 * back to the page they came from — see `routeForActivity`.
 */

export type FamilyModuleKey =
  | "invite"
  | "news"
  | "tasks"
  | "keydates"
  | "reports"
  | "suggestions"
  | "polls"
  | "tree"
  | "history"
  | "village"
  | "traditions"
  | "villageTraditions"
  | "notes"
  | "heroes"
  | "safety"
  | "language"
  | "donations";

export interface FamilyLike {
  _id: string;
  familyName?: string;
  familyType?: string;
  inviteCode?: string;
  members?: any[];
  owner?: any[] | any;
  unreadSummary?: Record<string, number>;
  contentStatus?: { type: string; unreadCount?: number }[];
}

export interface FamilyModule {
  key: FamilyModuleKey;
  label: string;
  /** Decorative identity color for the module icon (same in every theme). */
  iconColor: string | "primary";
  Icon: React.ComponentType<{ size?: number; color?: string }>;
  /** FamilyContent.contentType this module lists, when it is a content module. */
  contentType?: string;
  /**
   * Every FamilyContent.contentType this module lists, when it covers more
   * than one ("Our Village & Traditions" = My Village + Village Tradition).
   * `contentType` stays the default type for new entries.
   */
  contentTypes?: string[];
  /** Types offered when adding an entry (defaults to `contentTypes`). */
  addTypes?: string[];
  /** Unread count source. */
  badge: (family: FamilyLike) => number;
}

const contentBadge = (...types: string[]) => (family: FamilyLike) =>
  (family.contentStatus || [])
    .filter((c) => types.includes(c.type))
    .reduce((sum, c) => sum + (c.unreadCount || 0), 0);
const summaryBadge = (key: string) => (family: FamilyLike) =>
  Number(family.unreadSummary?.[key] || 0);

export const FAMILY_MODULES: Record<FamilyModuleKey, FamilyModule> = {
  invite: { key: "invite", label: "Invite", iconColor: "primary", Icon: UserPlus, badge: () => 0 },
  news: { key: "news", label: "News", iconColor: "primary", Icon: FileText, badge: summaryBadge("news") },
  tasks: {
    key: "tasks",
    label: "Tasks",
    iconColor: "#10B981",
    Icon: ClipboardList,
    badge: (f) => summaryBadge("tasks")(f) || contentBadge("Task")(f),
  },
  keydates: {
    key: "keydates",
    label: "Key Dates",
    iconColor: "#F59E0B",
    Icon: Calendar,
    contentType: "Key Date",
    badge: contentBadge("Key Date"),
  },
  reports: { key: "reports", label: "Reports", iconColor: "#6366F1", Icon: BarChart3, badge: summaryBadge("reports") },
  suggestions: {
    key: "suggestions",
    label: "Resolutions",
    iconColor: "#F59E0B",
    Icon: MessageSquare,
    contentType: "Resolution",
    badge: contentBadge("Resolution"),
  },
  polls: { key: "polls", label: "Polls", iconColor: "#8B5CF6", Icon: BarChart3, badge: summaryBadge("polls") },
  tree: {
    key: "tree",
    label: "Family Tree",
    iconColor: "#059669",
    Icon: GitGraph,
    contentType: "Family Tree",
    badge: contentBadge("Family Tree"),
  },
  history: {
    key: "history",
    label: "Our History",
    iconColor: "#7C3AED",
    Icon: History,
    contentType: "History",
    badge: contentBadge("History"),
  },
  village: {
    key: "village",
    label: "Village",
    iconColor: "#D97706",
    Icon: MapPin,
    contentType: "My Village",
    badge: contentBadge("My Village"),
  },
  traditions: {
    key: "traditions",
    label: "Our Tradition",
    iconColor: "#DC2626",
    Icon: ShieldCheck,
    contentType: "Village Tradition",
    badge: contentBadge("Village Tradition"),
  },
  villageTraditions: {
    key: "villageTraditions",
    label: "Our Village & Traditions",
    iconColor: "#D97706",
    Icon: Landmark,
    contentType: "My Village",
    contentTypes: ["My Village", "Village Tradition"],
    badge: contentBadge("My Village", "Village Tradition"),
  },
  notes: { key: "notes", label: "Personal Notes", iconColor: "#0EA5E9", Icon: StickyNote, badge: () => 0 },
  heroes: {
    key: "heroes",
    label: "Family Heroes",
    iconColor: "#B45309",
    Icon: Crown,
    contentType: "Hero",
    // "Patriarch" is the legacy type for the same thing — still listed.
    contentTypes: ["Hero", "Patriarch"],
    addTypes: ["Hero"],
    badge: contentBadge("Hero", "Patriarch"),
  },
  safety: { key: "safety", label: "Safety Net", iconColor: "#F43F5E", Icon: ShieldCheck, badge: contentBadge("Safety Net") },
  language: {
    key: "language",
    label: "Our Language",
    iconColor: "#2563EB",
    Icon: BookOpen,
    contentType: "Language Lesson",
    badge: contentBadge("Language Lesson"),
  },
  donations: { key: "donations", label: "Donations", iconColor: "#EF4444", Icon: Heart, badge: summaryBadge("donations") },
};

// Nuclear and Extended families share one module set (feature parity).
const FAMILY_MODULE_KEYS: FamilyModuleKey[] = [
  "news", "suggestions", "history", "villageTraditions", "notes", "language",
  "heroes", "tree", "polls", "donations", "tasks", "keydates", "safety", "invite",
];

const MODULES_BY_FAMILY_TYPE: Record<string, FamilyModuleKey[]> = {
  "Nuclear Family": FAMILY_MODULE_KEYS,
  "Extended Family": FAMILY_MODULE_KEYS,
  "Workplace Team": ["news", "suggestions", "tasks", "reports", "polls", "donations", "invite"],
  "Religious Group": ["news", "suggestions", "keydates", "polls", "donations", "invite"],
  Community: [
    "news", "suggestions", "history", "village", "traditions", "heroes",
    "language", "notes", "polls", "donations", "invite",
  ],
  Others: ["news", "suggestions", "tasks", "reports", "polls", "donations", "keydates", "safety", "invite"],
};
const DEFAULT_MODULES: FamilyModuleKey[] = ["news", "suggestions", "tasks", "polls", "invite"];

// Per-family-type naming (and, for heroes, which entry types the module holds).
const FAMILY_OVERRIDES: Partial<Record<FamilyModuleKey, Partial<FamilyModule>>> = {
  history: { label: "Our Family History" },
};
const MODULE_OVERRIDES: Record<string, Partial<Record<FamilyModuleKey, Partial<FamilyModule>>>> = {
  "Nuclear Family": FAMILY_OVERRIDES,
  "Extended Family": FAMILY_OVERRIDES,
  Community: {
    heroes: {
      label: "Kings & Heroes Past",
      contentType: "King",
      contentTypes: ["King", "Hero", "Patriarch"],
      addTypes: ["King", "Hero"],
      badge: contentBadge("King", "Hero", "Patriarch"),
    },
  },
};

/** A module as it appears in a given kind of circle (label + content types). */
export function moduleFor(key: FamilyModuleKey, familyType?: string): FamilyModule {
  const override = (familyType && MODULE_OVERRIDES[familyType]?.[key]) || null;
  return override ? { ...FAMILY_MODULES[key], ...override } : FAMILY_MODULES[key];
}

export function modulesForFamily(familyType?: string): FamilyModule[] {
  const keys = (familyType && MODULES_BY_FAMILY_TYPE[familyType]) || DEFAULT_MODULES;
  return keys.map((k) => moduleFor(k, familyType));
}

/** What one entry of a content type is called ("New Tradition"). */
export const CONTENT_TYPE_NOUN: Record<string, string> = {
  History: "History Entry",
  "Family History": "History Entry",
  "My Village": "Village Entry",
  "Village Story": "Village Story",
  "Village Tradition": "Tradition",
  "Language Lesson": "Language Lesson",
  "Family Tree": "Family Member",
  King: "King",
  Hero: "Hero",
  Patriarch: "Patriarch",
  Resolution: "Resolution",
  "Key Date": "Key Date",
};
export const contentTypeNoun = (contentType?: string) =>
  (contentType && CONTENT_TYPE_NOUN[contentType]) || contentType || "Entry";

const idOf = (v: any) => (v && typeof v === "object" ? String(v._id || "") : String(v || ""));

export function isFamilyOwner(family: FamilyLike | undefined, userId?: string) {
  if (!family || !userId) return false;
  const owners = Array.isArray(family.owner) ? family.owner : family.owner ? [family.owner] : [];
  return owners.some((o) => idOf(o) === String(userId));
}

/** The params every family module screen expects. */
export function moduleParams(family: FamilyLike, isOwner: boolean) {
  return {
    familyId: family._id,
    familyName: family.familyName || "",
    familyCode: family.inviteCode || "",
    isOwner: String(isOwner),
    currentMembers: JSON.stringify(family.members || []),
  };
}

/** Where a module lives. */
export function routeForModule(
  key: FamilyModuleKey,
  family: FamilyLike,
  isOwner: boolean,
  userId?: string
): Href {
  const params = moduleParams(family, isOwner);
  const mod = moduleFor(key, family.familyType);

  switch (key) {
    case "invite":
      return { pathname: "/family/invite", params } as Href;
    case "news":
      return { pathname: "/family/news/news", params } as Href;
    case "tasks":
      return { pathname: "/family/tasks/tasks", params } as Href;
    case "keydates":
      return {
        pathname: "/family/keydates",
        params: { familyId: family._id, contentType: "Key Date", isOwner: String(isOwner) },
      } as Href;
    case "reports":
      return { pathname: "/family/reports", params: { ...params, userId: userId || "" } } as Href;
    case "polls":
      return { pathname: "/family/polls/polls", params } as Href;
    case "safety":
      return { pathname: "/(routers)/family/SafetyNetPage", params } as Href;
    case "donations":
      return { pathname: "/family/donations", params } as Href;
    case "notes":
      // Personal Notes are private to the user; the family is passed so a
      // note written from here is filed under this circle.
      return {
        pathname: "/(routers)/family/notes",
        params: { familyId: family._id, familyName: family.familyName || "" },
      } as Href;
    default: {
      const types = mod.contentTypes || [mod.contentType || "History"];
      return {
        pathname: "/family/contents/content-management",
        params: {
          ...params,
          contentType: mod.contentType || types[0],
          contentTypes: types.join(","),
          addTypes: (mod.addTypes || types).join(","),
          title: mod.label,
        },
      } as Href;
    }
  }
}

/** Module that lists a given FamilyContent.contentType. */
export function moduleForContentType(contentType?: string, familyType?: string): FamilyModuleKey | null {
  if (!contentType) return null;
  const lists = (m: FamilyModule) => (m.contentTypes || (m.contentType ? [m.contentType] : [])).includes(contentType);
  // Prefer a module this kind of circle actually shows (a village entry lives
  // in "Our Village & Traditions" for families, "Village" for communities).
  const shown = modulesForFamily(familyType).find(lists);
  if (shown) return shown.key;
  const hit = (Object.values(FAMILY_MODULES) as FamilyModule[]).find(lists);
  return hit ? hit.key : null;
}

/** Activity card (UnifiedContent type "activity") -> source page. */
export function routeForActivity(
  meta: Record<string, any> | undefined,
  family: FamilyLike,
  isOwner: boolean,
  userId?: string
): Href | null {
  if (!meta) return null;
  switch (meta.sourceType) {
    case "donation":
    case "contribution":
      return routeForModule("donations", family, isOwner, userId);
    case "safety_net":
      return routeForModule("safety", family, isOwner, userId);
    case "private_note":
      return routeForModule("notes", family, isOwner, userId);
    case "family_content": {
      const key = moduleForContentType(meta.contentType, family.familyType);
      if (key) return routeForModule(key, family, isOwner, userId);
      return {
        pathname: "/family/contents/content-management",
        params: { ...moduleParams(family, isOwner), contentType: meta.contentType || "History" },
      } as Href;
    }
    default:
      return null;
  }
}

/** Icon + label for an activity card. */
export function activityPresentation(meta: Record<string, any> | undefined): {
  module: FamilyModule | null;
  label: string;
} {
  if (!meta) return { module: null, label: "Update" };
  switch (meta.sourceType) {
    case "donation":
      return { module: FAMILY_MODULES.donations, label: "New donation campaign" };
    case "contribution":
      return { module: FAMILY_MODULES.donations, label: "Donation" };
    case "safety_net":
      return {
        module: FAMILY_MODULES.safety,
        label: meta.action === "released" ? "Safety Net opened" : "Safety Net",
      };
    case "family_content": {
      const key = moduleForContentType(meta.contentType);
      const module = key ? FAMILY_MODULES[key] : FAMILY_MODULES.history;
      const label = `New ${contentTypeNoun(meta.contentType || "post").toLowerCase()}`;
      return { module, label };
    }
    default:
      return { module: null, label: "Update" };
  }
}
