import { supabase } from "./client";
const nativeFetch = window.fetch.bind(window);
let token = "";
let installed = false;
export function installTerminalFetch() {
  if (installed) return;
  installed = true;
  window.fetch = async (input, init) => {
    const url = new URL(
      typeof input === "string" ? input : input instanceof URL ? input.href : input.url,
      location.origin,
    );
    if (url.origin !== location.origin || !url.pathname.startsWith("/api/")) return nativeFetch(input, init);
    const headers = new Headers(input instanceof Request ? input.headers : undefined);
    new Headers(init?.headers).forEach((v, k) => headers.set(k, v));
    if (token) headers.set("Authorization", `Bearer ${token}`);
    // A new user action waits briefly for the previous atomic research save.
    for (let attempt = 0; ; attempt++) {
      const response = await nativeFetch(input, { ...init, headers });
      if (response.status !== 409 || attempt >= 8 || init?.signal?.aborted) return response;
      await new Promise((resolve) => setTimeout(resolve, 750 + attempt * 250));
    }
  };
}
export function terminalToken(value: string) {
  token = value;
}
const privateKey = (key: string) => key.startsWith("intel:") || key.startsWith("tsi:");
let cleanup: (() => void) | null = null;
export async function hydrateTerminalStorage(userId: string) {
  cleanup?.();
  const { data, error } = await supabase.from("terminal_browser_state").select("key,value");
  if (error) throw error;
  const values = new Map<string, string>((data || []).map((r) => [r.key, r.value]));
  const originals = {
    get: Storage.prototype.getItem,
    set: Storage.prototype.setItem,
    remove: Storage.prototype.removeItem,
  };
  const outboxKey = `account:${userId}:outbox`;
  let pending: [string, string | null][] = [];
  try {
    pending = JSON.parse(originals.get.call(localStorage, outboxKey) || "[]");
  } catch {
    /* Keep server state when local metadata is malformed. */
  }
  const dirty = new Map<string, string | null>(pending.filter(([key]) => privateKey(key)));
  for (const [key, value] of dirty) {
    if (value === null) values.delete(key);
    else values.set(key, value);
  }
  function keepOutbox() {
    originals.set.call(localStorage, outboxKey, JSON.stringify([...dirty]));
  }
  let timer: ReturnType<typeof setTimeout> | undefined;
  let saving = false;
  let active = true;
  function status(error: string) {
    window.dispatchEvent(new CustomEvent("intel:cloud-save", { detail: error }));
  }
  async function flush() {
    if (saving || !dirty.size || !active) return;
    saving = true;
    const batch = [...dirty];
    dirty.clear();
    try {
      for (const [key, value] of batch) {
        const result =
          value === null
            ? await supabase.from("terminal_browser_state").delete().eq("user_id", userId).eq("key", key)
            : await supabase
                .from("terminal_browser_state")
                .upsert({ user_id: userId, key, value, updated_at: new Date().toISOString() });
        if (result.error) throw result.error;
      }
      status("");
    } catch (error) {
      for (const [key, value] of batch) if (!dirty.has(key)) dirty.set(key, value);
      status(error instanceof Error ? error.message : "Account sync failed. Your changes remain in this browser.");
    } finally {
      keepOutbox();
      saving = false;
      if (dirty.size && active) timer = setTimeout(flush, 5000);
    }
  }
  // This tab reads only its signed-in account, never the local owner's old keys.
  Storage.prototype.getItem = function (key) {
    return this === localStorage && privateKey(String(key))
      ? (values.get(String(key)) ?? null)
      : originals.get.call(this, key);
  };
  Storage.prototype.setItem = function (key, value) {
    if (this !== localStorage || !privateKey(String(key))) return originals.set.call(this, key, value);
    values.set(String(key), String(value));
    originals.set.call(this, `account:${userId}:${key}`, String(value));
    dirty.set(String(key), String(value));
    keepOutbox();
    clearTimeout(timer);
    timer = setTimeout(flush, 500);
  };
  Storage.prototype.removeItem = function (key) {
    if (this !== localStorage || !privateKey(String(key))) return originals.remove.call(this, key);
    values.delete(String(key));
    originals.remove.call(this, `account:${userId}:${key}`);
    dirty.set(String(key), null);
    keepOutbox();
    clearTimeout(timer);
    timer = setTimeout(flush, 500);
  };
  if (dirty.size) timer = setTimeout(flush, 500);
  const beforeUnload = (event: BeforeUnloadEvent) => {
    if (dirty.size || saving) {
      event.preventDefault();
      event.returnValue = "";
    }
  };
  window.addEventListener("beforeunload", beforeUnload);
  cleanup = () => {
    active = false;
    clearTimeout(timer);
    Storage.prototype.getItem = originals.get;
    Storage.prototype.setItem = originals.set;
    Storage.prototype.removeItem = originals.remove;
    window.removeEventListener("beforeunload", beforeUnload);
  };
  return cleanup;
}
