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
  /** Unread count source. */
  badge: (family: FamilyLike) => number;
}

const contentBadge = (type: string) => (family: FamilyLike) =>
  (family.contentStatus || []).find((c) => c.type === type)?.unreadCount || 0;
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
    label: "Tree",
    iconColor: "#059669",
    Icon: GitGraph,
    contentType: "Family Tree",
    badge: contentBadge("Family Tree"),
  },
  history: {
    key: "history",
    label: "History",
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
    label: "Traditions",
    iconColor: "#DC2626",
    Icon: ShieldCheck,
    contentType: "Village Tradition",
    badge: contentBadge("Village Tradition"),
  },
  safety: { key: "safety", label: "Safety Net", iconColor: "#F43F5E", Icon: ShieldCheck, badge: contentBadge("Safety Net") },
  language: {
    key: "language",
    label: "Language",
    iconColor: "#2563EB",
    Icon: BookOpen,
    contentType: "Language Lesson",
    badge: contentBadge("Language Lesson"),
  },
  donations: { key: "donations", label: "Donations", iconColor: "#EF4444", Icon: Heart, badge: summaryBadge("donations") },
};

const MODULES_BY_FAMILY_TYPE: Record<string, FamilyModuleKey[]> = {
  "Nuclear Family": [
    "news", "suggestions", "tasks", "keydates", "tree", "history", "village",
    "traditions", "language", "polls", "donations", "safety", "invite",
  ],
  "Extended Family": [
    "news", "suggestions", "history", "village", "traditions", "language",
    "polls", "donations", "tasks", "keydates", "safety", "invite",
  ],
  "Workplace Team": ["news", "suggestions", "tasks", "reports", "polls", "donations", "invite"],
  "Religious Group": ["news", "suggestions", "keydates", "polls", "donations", "invite"],
  Community: ["news", "suggestions", "history", "village", "traditions", "language", "polls", "donations", "invite"],
  Others: ["news", "suggestions", "tasks", "reports", "polls", "donations", "keydates", "safety", "invite"],
};
const DEFAULT_MODULES: FamilyModuleKey[] = ["news", "suggestions", "tasks", "polls", "invite"];

export function modulesForFamily(familyType?: string): FamilyModule[] {
  const keys = (familyType && MODULES_BY_FAMILY_TYPE[familyType]) || DEFAULT_MODULES;
  return keys.map((k) => FAMILY_MODULES[k]);
}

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
  const content = (contentType: string) =>
    ({ pathname: "/family/contents/content-management", params: { ...params, contentType } }) as Href;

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
    default: {
      const contentType = FAMILY_MODULES[key].contentType;
      return content(contentType || "History");
    }
  }
}

/** Module that lists a given FamilyContent.contentType. */
export function moduleForContentType(contentType?: string): FamilyModuleKey | null {
  if (!contentType) return null;
  const hit = (Object.values(FAMILY_MODULES) as FamilyModule[]).find((m) => m.contentType === contentType);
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
    case "family_content": {
      const key = moduleForContentType(meta.contentType);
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
      const label = meta.contentType === "Resolution" ? "New resolution" : `New ${String(meta.contentType || "post").toLowerCase()}`;
      return { module, label };
    }
    default:
      return { module: null, label: "Update" };
  }
}
