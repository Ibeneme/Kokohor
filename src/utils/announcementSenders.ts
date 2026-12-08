/**
 * Mirrors kindred-server's utils/kokohor/authorizedSenders.js.
 *
 * This only decides whether to SHOW the announcements entry point. The server
 * re-checks the same list on every announcement write, so a user who reaches
 * the screen another way still can't post one.
 */
export const ANNOUNCEMENT_SENDER_EMAILS = [
  "ikennaibenemee@gmail.com",
  "bensonogholi@gmail.com",
];

export function isAnnouncementSender(email?: string | null): boolean {
  if (!email) return false;
  return ANNOUNCEMENT_SENDER_EMAILS.includes(email.trim().toLowerCase());
}
