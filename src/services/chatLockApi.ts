import axiosInstance from "@/src/redux/services/axiosInstance";

export type ChatLockMode = "all" | "specific";

export interface ChatLockState {
  hasPasscode: boolean;
  mode: ChatLockMode;
  lockedChatIds: string[];
}

/** Enable (or change) the chat lock passcode. mode "all" ignores lockedChatIds server-side. */
export async function setChatLock(
  passcode: string,
  mode: ChatLockMode,
  lockedChatIds: string[] = []
): Promise<{ message: string }> {
  const res = await axiosInstance.post("/users/chat-lock/set", {
    passcode,
    mode,
    lockedChatIds,
  });
  return res.data;
}

/**
 * Verify a passcode. If no lock is set, resolves immediately with
 * `{ locked: false }`. On a wrong passcode the promise rejects with the
 * server's error (which carries a lockout message after 5 misses).
 */
export async function verifyChatLock(
  passcode: string
): Promise<{ locked: boolean; mode?: ChatLockMode; lockedChatIds?: string[] }> {
  const res = await axiosInstance.post("/users/chat-lock/verify", { passcode });
  return res.data;
}

export async function disableChatLock(): Promise<{ message: string }> {
  const res = await axiosInstance.post("/users/chat-lock/disable", {});
  return res.data;
}
