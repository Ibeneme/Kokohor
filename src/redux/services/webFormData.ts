import { Platform } from "react-native";
import type { InternalAxiosRequestConfig } from "axios";

/**
 * React Native sends a file by appending `{ uri, name, type }` to FormData.
 * A browser would turn that object into the text "[object Object]", so on
 * the web such parts are held back and added as real files just before the
 * request is sent (reading them is asynchronous; append() is not).
 */
type FilePart = { field: string; uri: string; name?: string; type?: string };
const pending = new WeakMap<FormData, FilePart[]>();

if (Platform.OS === "web" && typeof FormData !== "undefined") {
  const append = FormData.prototype.append as any;
  FormData.prototype.append = function (this: FormData, field: string, value: any, ...rest: any[]) {
    if (value && typeof value === "object" && typeof value.uri === "string") {
      const parts = pending.get(this) ?? [];
      parts.push({ field, uri: value.uri, name: value.name, type: value.type });
      pending.set(this, parts);
      return;
    }
    append.call(this, field, value, ...rest);
  } as any;
}

export async function resolveWebFiles(config: InternalAxiosRequestConfig) {
  const parts = pending.get(config.data);
  if (!parts) return config;
  pending.delete(config.data);
  for (const p of parts) {
    const blob = await (await fetch(p.uri)).blob();
    const type = blob.type || p.type || "application/octet-stream";
    // Picked files have blob: / data: addresses, so names derived from them
    // can be unusable; the server only needs a sensible extension.
    const ext = type.split("/")[1]?.split(/[;+]/)[0] || "bin";
    const name = p.name && p.name.length < 120 && !/[,;:]/.test(p.name) ? p.name : `file.${ext}`;
    (config.data as FormData).append(p.field, new File([blob], name, { type }) as any);
  }
  return config;
}
