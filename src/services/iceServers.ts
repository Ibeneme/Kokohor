import axiosInstance from "@/src/redux/services/axiosInstance";

/**
 * STUN/TURN servers for WebRTC, fetched from our own API
 * (GET /calls/ice-servers, authenticated) so the TURN provider key is no
 * longer shipped inside the app. Cached for 10 minutes; falls back to STUN.
 *
 * Media itself is encrypted end-to-end by WebRTC (DTLS-SRTP) — a TURN relay
 * only forwards encrypted packets and can't listen in.
 */
const STUN_ONLY = [{ urls: "stun:stun.l.google.com:19302" }];
let cached: { servers: any[]; at: number } | null = null;

export async function getIceServers(): Promise<any[]> {
  if (cached && Date.now() - cached.at < 10 * 60_000) return cached.servers;
  try {
    const res = await axiosInstance.get("/calls/ice-servers", { timeout: 3500 });
    const servers = res.data?.iceServers;
    if (!Array.isArray(servers) || servers.length === 0) throw new Error("no ice servers");
    cached = { servers, at: Date.now() };
    return servers;
  } catch {
    return STUN_ONLY;
  }
}
