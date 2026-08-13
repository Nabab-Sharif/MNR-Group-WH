import { supabase } from "@/integrations/supabase/client";
import { fetchSyncSnapshot } from "@/services/AdminService";
import { getSessionToken } from "@/lib/session";
import { store } from "./index";
import {
  unitsSlice,
  buyersSlice,
  entriesSlice,
  rowsSlice,
  usersSlice,
  userBuyersSlice,
  notificationsSlice,
  syncSlice,
} from "./slices";
import { idbGetAll, metaSet } from "./idb";

let started = false;

async function hydrateFromIDB() {
  const [units, buyers, entries, rows, users, userBuyers, notifications] =
    await Promise.all([
      idbGetAll("units"),
      idbGetAll("buyers"),
      idbGetAll("carton_entries"),
      idbGetAll("carton_rows"),
      idbGetAll("users"),
      idbGetAll("user_buyers"),
      idbGetAll("notifications"),
    ]);
  store.dispatch(unitsSlice.actions.hydrate(units));
  store.dispatch(buyersSlice.actions.hydrate(buyers));
  store.dispatch(entriesSlice.actions.hydrate(entries));
  store.dispatch(rowsSlice.actions.hydrate(rows));
  store.dispatch(usersSlice.actions.hydrate(users));
  store.dispatch(userBuyersSlice.actions.hydrate(userBuyers));
  store.dispatch(notificationsSlice.actions.hydrate(notifications));
  store.dispatch(syncSlice.actions.setHydrated(true));
}

async function fetchFresh(_userId?: string) {
  // No signed-in session yet (e.g. login screen) — the server would reject the
  // request, so skip the round-trip entirely.
  if (!getSessionToken()) return;
  store.dispatch(syncSlice.actions.setSyncing(true));
  try {
    // All reads are authorised server-side; tables are not readable with the
    // browser key.
    const snap = await fetchSyncSnapshot();
    if (!snap) return;
    const reconcile = (slice: any, fresh: any[] | null | undefined) => {
      if (!fresh) return;
      const state: any = store.getState();
      const localIds: string[] = Object.keys(state[slice.name]?.byId || {});
      const freshIds = new Set(fresh.map((r: any) => r.id));
      // Prune rows that no longer exist server-side (hard-deleted or soft-deleted)
      localIds.forEach((id) => {
        if (!freshIds.has(id)) store.dispatch(slice.actions.removeOne(id));
      });
      store.dispatch(slice.actions.upsertMany(fresh as any));
    };
    reconcile(unitsSlice, snap.units);
    reconcile(buyersSlice, snap.buyers);
    reconcile(entriesSlice, snap.carton_entries);
    reconcile(rowsSlice, snap.carton_rows);
    reconcile(usersSlice, snap.users);
    reconcile(userBuyersSlice, snap.user_buyers);
    if (snap.notifications)
      store.dispatch(notificationsSlice.actions.upsertMany(snap.notifications));
    const now = Date.now();
    store.dispatch(syncSlice.actions.setLastSync(now));
    metaSet("lastSyncAt", now).catch(() => {});
  } catch (e) {
    console.warn("[sync] fetchFresh failed (likely offline)");
  } finally {
    store.dispatch(syncSlice.actions.setSyncing(false));
  }
}




let pollTimer: ReturnType<typeof setInterval> | null = null;

// Realtime postgres_changes require table-level read access, which is
// intentionally revoked. Poll the authorised server snapshot instead.
function startPolling(userId?: string) {
  if (pollTimer) return;
  pollTimer = setInterval(() => {
    if (typeof document !== "undefined" && document.hidden) return;
    fetchFresh(userId);
  }, 15000);
  if (typeof window !== "undefined") {
    window.addEventListener("focus", () => fetchFresh(userId));
  }
}

function warmBackend() {
  // Pre-warm the edge function so the first data-entry save doesn't pay cold-start cost
  supabase.functions
    .invoke("admin-operations", { body: { action: "ping" } })
    .catch(() => {});
}

export async function startSync(userId?: string) {
  if (started) {
    // if user changed, refetch notifications-scoped data
    if (userId) fetchFresh(userId);
    return;
  }
  started = true;
  warmBackend();
  if (typeof window !== "undefined") {
    window.addEventListener("online", () => {
      store.dispatch(syncSlice.actions.setOnline(true));
      fetchFresh(userId);
    });
    window.addEventListener("offline", () => {
      store.dispatch(syncSlice.actions.setOnline(false));
    });
  }
  // Show cached data immediately, then refresh in the background (non-blocking)
  await hydrateFromIDB();
  startPolling(userId);
  fetchFresh(userId);
}

export function stopSync() {
  if (pollTimer) {
    clearInterval(pollTimer);
    pollTimer = null;
  }
  started = false;
}
