import { supabase } from "@/integrations/supabase/client";
import { getSessionToken } from "@/lib/session";

// Every privileged call carries the signed session token. The server derives the
// acting user from the token — client-supplied user ids are never trusted.
const call = async (body: Record<string, unknown>) => {
  const res = await supabase.functions.invoke("admin-operations", {
    body: { ...body, token: getSessionToken() },
  });
  if (res.error) throw new Error("Request failed. Please try again.");
  if (res.data?.error) throw new Error(res.data.error);
  return res.data;
};

const invoke = async (body: Record<string, unknown>) => (await call(body))?.data;

// Full user records (access IDs, phone, login audit) — admins only
export const listUsers = async (_userId?: string) =>
  invoke({ action: "list-users" });

// Notification maintenance (client writes to notifications are blocked by RLS)
export const markAllNotificationsRead = async (_userId?: string) =>
  invoke({ action: "notif-read-all" });
export const deleteNotification = async (_userId: string, id: string) =>
  invoke({ action: "notif-delete", id });
export const clearNotifications = async (_userId?: string) =>
  invoke({ action: "notif-clear" });

// ---- Scoped server-side reads ---------------------------------------------
export const fetchSyncSnapshot = async () => invoke({ action: "sync-all" });
export const listNotifications = async (limit = 20) =>
  invoke({ action: "notif-list", limit });
export const locateEntry = async (entryId: string) =>
  invoke({ action: "entry-locate", entryId });
export const fetchEntryHistory = async (entryId: string) =>
  invoke({ action: "entry-history", entryId });
export const deleteEntryHistory = async (payload: {
  entryId?: string;
  eventId?: string;
}) => invoke({ action: "history-delete", ...payload });
export const fetchBuyerEntries = async (buyerId: string) =>
  invoke({ action: "buyer-entries", buyerId });
export const fetchAdminLists = async () => invoke({ action: "admin-lists" });

type Table = "units" | "users" | "buyers" | "carton_entries" | "carton_rows";

interface Params {
  action: "insert" | "update" | "delete" | "soft-delete" | "restore" | "purge";
  table: Table;
  data: Record<string, unknown>;
  userId: string;
}

export const adminOperation = async (params: Params) =>
  invoke({ ...params });

export const createEntryWithRows = async (payload: {
  entry: Record<string, unknown>;
  rows: Record<string, unknown>[];
  userId: string;
}) => {
  const res = await call({ action: "create-entry", ...payload });
  return { entry: res?.data, rows: (res?.rows || []) as any[] };
};

export const updateEntryWithRows = async (payload: {
  entryId: string;
  entry: Record<string, unknown>;
  rows: Record<string, unknown>[];
  userId: string;
}) => {
  const res = await call({ action: "update-entry", ...payload });
  return { entry: res?.data, rows: (res?.rows || []) as any[] };
};

export const bulkOperation = async (payload: {
  action: "bulk-soft-delete" | "bulk-restore" | "bulk-purge";
  table: "units" | "users" | "buyers" | "carton_entries";
  ids: string[];
  userId: string;
}) => invoke({ ...payload });

export const exportAll = async (_userId?: string) =>
  invoke({ action: "export-all" });

export const importAll = async (
  _userId: string,
  payload: Record<string, unknown>,
) => invoke({ action: "import-all", payload });
