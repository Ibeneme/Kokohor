import axios, { InternalAxiosRequestConfig, AxiosResponse } from "axios";
import NetInfo from "@react-native-community/netinfo";
import { router } from "expo-router";
import { DeviceEventEmitter } from "react-native";
import { getAuthToken, removeAuthToken } from "./secureStore";
import { config } from "./config";
import { resolveWebFiles } from "./webFormData";

const BASE_URL = config.apiBaseUrl;

// Prevent concurrent/recursive logout invocations
let isLoggingOut = false;

/**
 * Skip redirect if request is already on auth/user routes
 */
const shouldSkipLogoutRedirect = (url?: string) => {
    if (!url) return false;
    return url.includes("/auth/") || url.includes("/user/");
};

/**
 * Centralized logout handler
 */
const logout = async (reason: string, requestUrl?: string) => {
    if (isLoggingOut) return;
    isLoggingOut = true;

    try {
        console.log(`[Axios] Logging out due to: ${reason}`);
        await removeAuthToken();

        if (!shouldSkipLogoutRedirect(requestUrl)) {
            router.replace("/(auth)/sign-in");
        }
    } finally {
        isLoggingOut = false;
    }
};

const axiosInstance = axios.create({
    baseURL: BASE_URL,
    timeout: 30000,
    headers: {
        "Content-Type": "application/json",
    },
});

/**
 * Request Interceptor
 */
axiosInstance.interceptors.request.use(
    async (config: InternalAxiosRequestConfig) => {
        await resolveWebFiles(config);
        // Skip attaching token on login/register endpoints
        if (config.url?.includes("/auth/")) {
            return config;
        }

        const token = await getAuthToken();
        if (token) {
            config.headers = config.headers ?? {};
            (config.headers as any).Authorization = `Bearer ${token}`;
        }
        return config;
    },
    (error) => {
        return Promise.reject(error);
    }
);

/**
 * Response Interceptor
 */
axiosInstance.interceptors.response.use(
    (response: AxiosResponse) => {
        return response;
    },
    async (error) => {
        const originalRequest = error.config as InternalAxiosRequestConfig & {
            _retry?: boolean;
        };

        // 1. Handle No Response
        //
        // Note this runs BEFORE the 401 branch below, which is what stops a
        // spell offline from being read as an expired token and signing the
        // user out — losing the session every time a lift loses signal.
        //
        // `offline` distinguishes "this device has no network" from "the
        // server is unreachable or broken", so a screen can stay quiet while
        // the offline bar is already explaining the situation instead of
        // stacking its own error on top.
        if (!error.response) {
            let offline = false;
            try {
                const state = await NetInfo.fetch();
                offline =
                    state.isConnected === false ||
                    state.isInternetReachable === false;
            } catch {
                // If NetInfo can't say, treat it as a server-side problem —
                // the honest default, since we have no evidence of offline.
            }
            if (!offline) console.warn("[Axios Error] No response from server");
            return Promise.reject({
                type: 'NETWORK',
                offline,
                message: offline
                    ? "You're offline. Showing saved content."
                    : "Network error. Please check your connection."
            });
        }

        const { status, data } = error.response;
        const requestUrl = originalRequest?.url ?? "";

        // 2. Handle 401 Unauthorized
        // Do NOT execute logout logic if the request was an auth endpoint or logout call
        if (status === 401 && !originalRequest._retry) {
            originalRequest._retry = true;

            if (!shouldSkipLogoutRedirect(requestUrl)) {
                await logout("401 Unauthorized", requestUrl);
            }
        }

        // 3. Handle 403 Forbidden / Suspension
        else if (status === 403) {
            const isSuspended = data?.isSuspended || false;
            const customMessage = data?.message || "Access Denied";

            if (isSuspended) {
                DeviceEventEmitter.emit("SHOW_GLOBAL_MODAL", {
                    title: "Account Suspended",
                    message: customMessage,
                    type: "SUSPENDED"
                });
            }
        }

        // 4. Default Error Logging. 4xx are expected outcomes the screens
        // handle themselves — warn (no red LogBox), keep error for 5xx.
        const summary = typeof data === "string" ? data.replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim().slice(0, 160) : data;
        if (status >= 500) console.error("[Axios Error]", status, requestUrl, summary);
        else console.warn("[Axios]", status, requestUrl, summary);

        return Promise.reject({
            status,
            message:
                data?.message ||
                (status === 404 ? "This feature isn't available on the server yet." : "Something went wrong"),
            data: data
        });
    }
);

export default axiosInstance;