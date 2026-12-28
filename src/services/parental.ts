import axiosInstance from "@/src/redux/services/axiosInstance";

export interface ChildRestrictions {
  blockStrangerMessages: boolean;
  blockStrangerCalls: boolean;
  inviteOnlyGroups: boolean;
  quietHours: { enabled: boolean; startMinute: number; endMinute: number };
  dailyScreenMinutes: number;
}

export interface ManagedChild {
  _id: string;
  firstName?: string;
  lastName?: string;
  email: string;
  profilePicture?: string | null;
  avatarConfig?: Record<string, any> | null;
  age: number | null;
  dateOfBirth: string | null;
  isMinor: boolean;
  graduatedAt: string | null;
  onboardingComplete: boolean;
  restrictions: ChildRestrictions;
  trustedContacts: string[];
  timezone?: string | null;
  screenTime?: ScreenTime;
  quietHoursActive?: boolean;
}

export interface PendingInvite {
  _id: string;
  email: string;
  childAgeAtSetup: number | null;
  childDateOfBirth: string | null;
  createdAt: string;
  expiresAt: string;
}

export interface AuditEvent {
  _id: string;
  type: string;
  summary: string;
  counterpartId?: { firstName?: string; lastName?: string } | null;
  createdAt: string;
  meta?: Record<string, any>;
}

export async function fetchChildren(): Promise<{
  children: ManagedChild[];
  pendingInvites: PendingInvite[];
  hasPin: boolean;
}> {
  const res = await axiosInstance.get("/parental/children");
  return {
    children: res.data?.children || [],
    pendingInvites: res.data?.pendingInvites || [],
    hasPin: !!res.data?.hasPin,
  };
}

/** Age (or date of birth) is required by the server — it drives graduation. */
export async function inviteChild(input: {
  email: string;
  age?: number;
  dateOfBirth?: string;
  firstName?: string;
}): Promise<{ message: string; email: string }> {
  const res = await axiosInstance.post("/parental/children/invite", input);
  return res.data;
}

/** Called by the CHILD with the code from their email. Returns a session. */
export async function verifyChildOtp(input: {
  email: string;
  otp: string;
  password?: string;
}): Promise<{ token: string; user: any }> {
  const res = await axiosInstance.post("/parental/children/verify", input);
  return res.data;
}

export async function completeChildProfile(input: {
  firstName: string;
  lastName?: string;
}): Promise<any> {
  const res = await axiosInstance.patch("/parental/children/complete-profile", input);
  return res.data.user;
}

export async function setParentalPin(pin: string): Promise<void> {
  await axiosInstance.post("/parental/pin", { pin });
}

export async function verifyParentalPin(pin: string): Promise<boolean> {
  const res = await axiosInstance.post("/parental/pin/verify", { pin });
  return !!res.data?.verified;
}

export async function updateRestrictions(
  childId: string,
  changes: Partial<ChildRestrictions> & { pin?: string }
): Promise<ManagedChild> {
  const res = await axiosInstance.patch(
    `/parental/children/${childId}/restrictions`,
    changes
  );
  return res.data.child;
}

export async function fetchActivity(childId: string): Promise<AuditEvent[]> {
  const res = await axiosInstance.get(`/parental/children/${childId}/activity`);
  return res.data?.events || [];
}

export async function fetchTrustedContacts(childId: string): Promise<any[]> {
  const res = await axiosInstance.get(`/parental/children/${childId}/trusted`);
  return res.data?.trustedContacts || [];
}

export async function addTrustedContact(childId: string, userId: string) {
  const res = await axiosInstance.post(`/parental/children/${childId}/trusted`, {
    userId,
  });
  return res.data.child as ManagedChild;
}

export async function removeTrustedContact(childId: string, userId: string) {
  const res = await axiosInstance.delete(
    `/parental/children/${childId}/trusted/${userId}`
  );
  return res.data.child as ManagedChild;
}

/** Mints a view-only token for the child account. */
export async function startViewOnly(
  childId: string,
  pin?: string
): Promise<{ token: string; child: ManagedChild }> {
  const res = await axiosInstance.post(
    `/parental/children/${childId}/view-only`,
    { pin }
  );
  return res.data;
}

export async function exitViewOnly(): Promise<{ actingParent: string | null }> {
  const res = await axiosInstance.post("/parental/view-only/exit", {});
  return res.data;
}

export interface ScreenTime {
  day: string;
  limitMinutes: number;
  usedMinutes: number;
  remainingMinutes: number | null;
  limitReached: boolean;
}

/** Live state for a managed child's phone; the extra fields are absent for everyone else. */
export interface MyParentalStatus {
  isManagedChild: boolean;
  justGraduated: boolean;
  age: number | null;
  restrictions: ChildRestrictions | null;
  onboardingComplete: boolean;
  viewOnly: boolean;
  guardianName?: string | null;
  quietHoursActive?: boolean;
  quietHours?: { enabled: boolean; startMinute: number; endMinute: number };
  screenTime?: ScreenTime;
  locked?: "quiet_hours" | "screen_time" | null;
}

function deviceTimeZone(): string {
  try {
    return Intl.DateTimeFormat().resolvedOptions().timeZone || "";
  } catch {
    return "";
  }
}

/** What restrictions apply to the signed-in account (also reports the phone's time zone). */
export async function fetchMyParentalStatus(): Promise<MyParentalStatus> {
  const res = await axiosInstance.get("/parental/me", { params: { tz: deviceTimeZone() } });
  return res.data;
}

/** A managed child's phone reports time spent in the app. */
export async function reportScreenTime(seconds: number): Promise<MyParentalStatus> {
  const res = await axiosInstance.post("/parental/me/usage", { seconds });
  return res.data;
}

export async function resendChildInvite(inviteId: string): Promise<string> {
  const res = await axiosInstance.post(`/parental/invites/${inviteId}/resend`, {});
  return res.data?.message || "New code sent.";
}

export async function cancelChildInvite(inviteId: string): Promise<void> {
  await axiosInstance.delete(`/parental/invites/${inviteId}`);
}

/** Turns parental controls off for good; the account becomes independent. */
export async function releaseChild(childId: string, pin?: string): Promise<void> {
  await axiosInstance.post(`/parental/children/${childId}/release`, { pin });
}

/** "21:00" style label from minutes-past-midnight. */
export function minutesToLabel(minutes: number): string {
  const m = ((minutes % 1440) + 1440) % 1440;
  const hh = String(Math.floor(m / 60)).padStart(2, "0");
  const mm = String(m % 60).padStart(2, "0");
  return `${hh}:${mm}`;
}
