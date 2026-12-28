/**
 * DM previews used to be stored with an emoji prefix ("📷 Sent a photo",
 * "🎥 Sent a video", "🎤 Sent a voice message"). The server no longer adds
 * them; this strips them from older messages so DM chat UI stays emoji-free.
 * User-typed text is never touched.
 */
const SYSTEM_PREFIX = /^(?:\u{1F4F7}|\u{1F3A5}|\u{1F3A4}|\u{1F4DE}|\u{1F4F9})️?\s*(Sent a (?:photo|video|voice message)|Missed .*call|(?:Video )?[Cc]all .*)$/u;

export function cleanSystemText(text?: string | null): string {
  if (!text) return "";
  const m = String(text).match(SYSTEM_PREFIX);
  return m ? m[1] : String(text);
}
