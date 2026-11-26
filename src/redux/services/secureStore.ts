import AsyncStorage from "@react-native-async-storage/async-storage";
import * as SecureStore from "expo-secure-store";
import { Platform } from "react-native";
import axios from "axios"; // FIX: Import standard axios instead of axiosInstance to break the require cycle
import { router } from "expo-router";
import { config } from "./config";

const TOKEN_KEY = "co_authTokens";
const LAST_ACCESS_KEY = "co_lastAccesss";
const SECURE_STORE_EMAIL_KEY = "userEmails";
const SECURE_STORE_PASSWORD_KEY = "userPasswords";

// Was a literal unfilled placeholder ("YOUR_API_BASE_URL"), which made the
// best-effort server-logout POST below always fail. Use the same
// apiBaseUrl the rest of the app talks to.
const BASE_URL = config.apiBaseUrl;

// Safe Base64 decoding for Hermes / React Native environment
const decodeJwt = (token: string) => {
  try {
    const [, payload] = token.split(".");
    if (!payload) return null;

    // Polyfill atob if running on native Hermes runtime
    const base64 = payload.replace(/-/g, "+").replace(/_/g, "/");
    const jsonPayload =
      typeof atob === "function"
        ? atob(base64)
        : Buffer.from(base64, "base64").toString("binary");

    return JSON.parse(jsonPayload);
  } catch {
    return null;
  }
};

const storage = {
  async getItem(key: string): Promise<string | null> {
    if (Platform.OS === "web") {
      return localStorage.getItem(key);
    }
    return await SecureStore.getItemAsync(key);
  },

  async setItem(key: string, value: string): Promise<void> {
    if (Platform.OS === "web") {
      localStorage.setItem(key, value);
      return;
    }
    await SecureStore.setItemAsync(key, value);
  },

  async removeItem(key: string): Promise<void> {
    if (Platform.OS === "web") {
      localStorage.removeItem(key);
      return;
    }
    await SecureStore.deleteItemAsync(key);
  },
};

export const isTokenValid = (token: string | null): boolean => {
  if (!token || typeof token !== "string" || token.trim() === "") return false;
  const decoded = decodeJwt(token);
  if (!decoded || !decoded.exp) return false;
  const now = Math.floor(Date.now() / 1000);
  return decoded.exp > now;
};

export const saveAuthToken = async (
  token: string | null | undefined
): Promise<void> => {
  try {
    if (!token || typeof token !== "string" || token.trim() === "") {
      await removeAuthToken();
      return;
    }

    if (!isTokenValid(token)) {
      await removeAuthToken();
      return;
    }

    await storage.setItem(TOKEN_KEY, token);
  } catch (error) {
    console.error("❌ Error saving auth token:", error);
  }
};

export const getAuthToken = async (): Promise<string | null> => {
  try {
    const token = await storage.getItem(TOKEN_KEY);

    if (!token || !isTokenValid(token)) {
      // Clear token locally directly to avoid network loop during app init
      await storage.removeItem(TOKEN_KEY);
      return null;
    }

    await storage.setItem(LAST_ACCESS_KEY, Date.now().toString());
    return token;
  } catch {
    return null;
  }
};

/**
 * Clears local storage immediately to prevent UI blocking loops.
 * Server logout request is fired non-blocking in the background using standard axios.
 */
export const removeAuthToken = async (): Promise<void> => {
  try {
    console.log("🧹 Removing auth token and credentials...");

    // Extract user ID before wiping keys
    const token = await storage.getItem(TOKEN_KEY);
    let userId: string | null = null;

    if (token) {
      const decoded = decodeJwt(token);
      userId =
        decoded?.id || decoded?.userId || decoded?.sub || decoded?._id || null;
    }

    // 1. Instantly clear local keys so the UI unblocks
    await storage.removeItem(TOKEN_KEY);
    await storage.removeItem(SECURE_STORE_EMAIL_KEY);
    await storage.removeItem(SECURE_STORE_PASSWORD_KEY);

    const authKeys = [
      "user_profile",
      "refresh_token",
      "telusmore_token",
      "telusmore_user",
      "userFullName",
      LAST_ACCESS_KEY,
    ];
    await AsyncStorage.multiRemove(authKeys);

    console.log("🧹 Auth local cleanup complete!");

    // 2. Best-effort server logout with standard axios (eliminates require cycle)
    if (userId) {
      axios
        .post(`${BASE_URL}/auth/logout`, { userId }, { timeout: 3000 })
        .catch((e) =>
          console.warn("⚠️ Background server logout skipped/failed:", e.message)
        );
    }

    if (router.canDismiss()) {
      router.dismissAll();
    }
  } catch (error: any) {
    console.error("❌ Error clearing auth token:", error);
  }
};