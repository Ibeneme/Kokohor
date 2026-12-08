import axiosInstance from "@/src/redux/services/axiosInstance";

export type AnnouncementType =
  | "announcement"
  | "warning"
  | "info"
  | "maintenance"
  | "custom";

export interface Announcement {
  _id: string;
  title: string;
  message: string;
  type: AnnouncementType;
  customType: string;
  /** Resolved label — the custom label when type is "custom". */
  displayType: string;
  startDate: string;
  deadline: string;
  isClosable: boolean;
  backgroundColor: string;
  textColor: string;
  isActive: boolean;
  createdAt: string;
}

export interface AnnouncementInput {
  title?: string;
  message: string;
  type: AnnouncementType;
  customType?: string;
  startDate: string | Date;
  deadline: string | Date;
  isClosable: boolean;
  backgroundColor: string;
  textColor: string;
}

/** Banner feed — only announcements whose window covers right now. */
export async function fetchActiveAnnouncements(): Promise<{
  announcements: Announcement[];
  canManage: boolean;
}> {
  const res = await axiosInstance.get("/announcements/active");
  return {
    announcements: res.data?.announcements || [],
    canManage: !!res.data?.canManage,
  };
}

/** Full list for the manager screen. 403s for anyone but an authorized sender. */
export async function listAnnouncements(): Promise<Announcement[]> {
  const res = await axiosInstance.get("/announcements");
  return res.data?.announcements || [];
}

export async function createAnnouncement(
  input: AnnouncementInput
): Promise<Announcement> {
  const res = await axiosInstance.post("/announcements", {
    ...input,
    startDate: new Date(input.startDate).toISOString(),
    deadline: new Date(input.deadline).toISOString(),
  });
  return res.data.announcement;
}

export async function updateAnnouncement(
  id: string,
  changes: Partial<AnnouncementInput> & { isActive?: boolean }
): Promise<Announcement> {
  const body: Record<string, any> = { ...changes };
  if (changes.startDate) body.startDate = new Date(changes.startDate).toISOString();
  if (changes.deadline) body.deadline = new Date(changes.deadline).toISOString();
  const res = await axiosInstance.patch(`/announcements/${id}`, body);
  return res.data.announcement;
}

export async function deleteAnnouncement(id: string): Promise<void> {
  await axiosInstance.delete(`/announcements/${id}`);
}
