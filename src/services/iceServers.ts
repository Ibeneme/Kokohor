import axiosInstance from "@/src/redux/services/axiosInstance";

/**
 * STUN/TURN servers for WebRTC, fetched from our own API
 * (GET /calls/ice-servers, authenticated) so the TURN key is never shipped
 * inside the app.
 *
 * STUN alone only works when at least one side has a simple NAT (most home
 * Wi-Fi). On mobile data (carrier-grade NAT), hotel/office Wi-Fi and strict
 * firewalls the media has to be relayed through TURN — so a response with no
 * TURN entry is treated as a failure: it is never cached, and the next call
 * asks the server again instead of being stuck on STUN for 10 minutes.
 *
 * Media stays end-to-end encrypted (DTLS-SRTP); a TURN relay only forwards
 * encrypted packets.
 */
const STUN_ONLY = [
  { urls: ["stun:stun.l.google.com:19302", "stun:stun1.l.google.com:19302"] },
];
const CACHE_MS = 5 * 60_000; // refresh in the background after this
const STALE_MS = 60 * 60_000; // still usable straight away (no waiting) up to this
let cached: { servers: any[]; at: number } | null = null;
let inflight: Promise<any[]> | null = null;

const urlsOf = (s: any): string[] => (Array.isArray(s?.urls) ? s.urls : s?.urls ? [s.urls] : []);

export const hasTurn = (servers: any[]) =>
  servers.some((s) => urlsOf(s).some((u) => /^turns?:/i.test(u)) && s.username && s.credential);

async function fetchOnce(timeout: number) {
  const res = await axiosInstance.get("/calls/ice-servers", { timeout });
  const servers = res.data?.iceServers;
  if (!Array.isArray(servers) || servers.length === 0) throw new Error("no ice servers");
  return servers;
}

export async function getIceServers(): Promise<any[]> {
  const age = cached ? Date.now() - cached.at : Infinity;
  if (cached && age < CACHE_MS) return cached.servers;
  if (cached && age < STALE_MS) {
    // Don't make a call wait on the network: use the recent list now and
    // refresh it in the background for the next call.
    if (!inflight) refresh();
    return cached.servers;
  }
  if (inflight) return inflight;
  return refresh();
}

function refresh(): Promise<any[]> {
  inflight = (async () => {
    let lastServers: any[] | null = null;
    // Two quick tries: the first request after a network switch often fails.
    for (const timeout of [3000, 4000]) {
      try {
        const servers = await fetchOnce(timeout);
        lastServers = servers;
        if (hasTurn(servers)) {
          cached = { servers, at: Date.now() };
          return servers;
        }
      } catch {
        /* retry */
      }
    }
    console.warn("[iceServers] no TURN server available — calls may fail on mobile data / strict NATs");
    return lastServers ?? STUN_ONLY;
  })().finally(() => {
    inflight = null;
  });
  return inflight!;
}

/** Ask for a fresh list (e.g. before an ICE restart). The current list stays
 * usable meanwhile, so nothing waits on the network. */
export function invalidateIceServers() {
  if (cached) cached = { ...cached, at: Date.now() - CACHE_MS };
}
