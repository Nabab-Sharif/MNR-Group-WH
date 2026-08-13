import { serve } from "https://deno.land/std@0.168.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
};

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, "Content-Type": "application/json" },
  });

const isValidTimestamp = (value: unknown) =>
  typeof value === "string" && value.trim().length > 0 && !Number.isNaN(Date.parse(value));

const isValidUuid = (value: unknown) =>
  typeof value === "string" &&
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(value);

// ---------------------------------------------------------------------------
// Session tokens (HMAC-SHA256 signed). The browser never gets to claim a user
// id directly: every privileged action must present a token minted by login.
// ---------------------------------------------------------------------------
const SESSION_TTL_SECONDS = 60 * 60 * 24 * 7; // 7 days
const enc = new TextEncoder();

const b64url = (bytes: Uint8Array) =>
  btoa(String.fromCharCode(...bytes)).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
const b64urlDecode = (s: string) => {
  const pad = s.replace(/-/g, "+").replace(/_/g, "/");
  const padded = pad + "=".repeat((4 - (pad.length % 4)) % 4);
  return Uint8Array.from(atob(padded), (c) => c.charCodeAt(0));
};

let hmacKey: CryptoKey | null = null;
async function getHmacKey() {
  if (hmacKey) return hmacKey;
  const secret = Deno.env.get("APP_SESSION_SECRET");
  if (!secret) throw new Error("APP_SESSION_SECRET missing");
  hmacKey = await crypto.subtle.importKey("raw", enc.encode(secret), { name: "HMAC", hash: "SHA-256" }, false, ["sign", "verify"]);
  return hmacKey;
}

async function signSession(userId: string) {
  const payload = b64url(enc.encode(JSON.stringify({ uid: userId, exp: Math.floor(Date.now() / 1000) + SESSION_TTL_SECONDS })));
  const sig = new Uint8Array(await crypto.subtle.sign("HMAC", await getHmacKey(), enc.encode(payload)));
  return `${payload}.${b64url(sig)}`;
}

async function verifySession(token: unknown): Promise<string | null> {
  if (typeof token !== "string" || token.length > 4096) return null;
  const [payload, sig] = token.split(".");
  if (!payload || !sig) return null;
  try {
    const ok = await crypto.subtle.verify("HMAC", await getHmacKey(), b64urlDecode(sig), enc.encode(payload));
    if (!ok) return null;
    const claims = JSON.parse(new TextDecoder().decode(b64urlDecode(payload)));
    if (!isValidUuid(claims?.uid)) return null;
    if (typeof claims?.exp !== "number" || claims.exp * 1000 < Date.now()) return null;
    return claims.uid as string;
  } catch {
    return null;
  }
}

// Never leak database/internal error text to the browser.
const safeError = (context: string, err: unknown) => {
  console.error(`[admin-operations] ${context}:`, err);
  const raw = typeof err === "string" ? err : (err as any)?.message || "";
  if (/duplicate key|already exists|unique constraint/i.test(raw)) return "This record already exists.";
  if (/foreign key/i.test(raw)) return "This record is still in use and cannot be changed.";
  if (/not-null|violates not null/i.test(raw)) return "A required field is missing.";
  return "Something went wrong. Please try again.";
};

const normalizeCell = (value: unknown) => (value === undefined || value === null ? "" : String(value).trim());


const isSameCartonRow = (before: Record<string, unknown>, after: Record<string, unknown>) =>
  Number(before?.cartons || 0) === Number(after?.cartons || 0) &&
  Number(before?.pcs_per_ctn || 0) === Number(after?.pcs_per_ctn || 0) &&
  normalizeCell(before?.location) === normalizeCell(after?.location) &&
  normalizeCell(before?.rack) === normalizeCell(after?.rack) &&
  normalizeCell(before?.remarks) === normalizeCell(after?.remarks);

const rowActionLabel = (beforeRows: Record<string, unknown>[] = [], afterRows: Record<string, unknown>[] = []) => {
  const beforeById = new Map(beforeRows.filter((r) => isValidUuid(r?.id)).map((r) => [String(r.id), r]));
  const afterById = new Map(afterRows.filter((r) => isValidUuid(r?.id)).map((r) => [String(r.id), r]));
  const added = afterRows.some((r) => !beforeById.has(String(r?.id || "")));
  const removed = beforeRows.some((r) => !afterById.has(String(r?.id || "")));
  const edited = afterRows.some((r) => {
    const prev = beforeById.get(String(r?.id || ""));
    return prev ? !isSameCartonRow(prev, r) : false;
  });
  if (added && !edited && !removed) return "add carton";
  if (removed) return "delete carton";
  if (added || edited) return "update";
  return "update";
};

const cleanCartonRowForWrite = (row: Record<string, unknown>, entryId?: string, preservedCreatedAt?: unknown, preservedUpdatedAt?: unknown, forceUpdatedAt?: unknown) => {
  const now = new Date().toISOString();
  const cleaned: Record<string, unknown> = {
    id: isValidUuid(row?.id) ? row.id : crypto.randomUUID(),
    cartons: Number(row?.cartons) || 0,
    pcs_per_ctn: Number(row?.pcs_per_ctn) || 0,
    location: row?.location || null,
    rack: row?.rack || null,
    remarks: row?.remarks || null,
  };

  if (entryId) cleaned.entry_id = entryId;
  else if (row?.entry_id) cleaned.entry_id = row.entry_id;

  const incomingCreatedAt = isValidTimestamp(row?.created_at) ? row.created_at : undefined;
  const createdAt = isValidTimestamp(preservedCreatedAt)
    ? preservedCreatedAt
    : incomingCreatedAt || now;
  cleaned.created_at = createdAt;
  cleaned.updated_at = isValidTimestamp(forceUpdatedAt)
    ? forceUpdatedAt
    : isValidTimestamp(preservedUpdatedAt)
      ? preservedUpdatedAt
      : now;

  return cleaned;
};

const TYPE_WORD: Record<string, string> = {
  sample: "Sample",
  inspection: "Inspection",
  ship: "Shipment",
  recv: "Stock",
  stock: "Stock",
};

// Detects a return event stored inside the entry's remarks meta JSON
function returnStatus(remarks: any): string | null {
  try {
    const m = typeof remarks === "string" ? JSON.parse(remarks) : remarks;
    const s = m?.status;
    if (s === "returned" || s === "partial_returned") return s;
  } catch { /* plain text remarks */ }
  return null;
}

// Builds a human notification title:
//  "Sample issue done", "Inspection issue done", "Shipment issue done",
//  "Return sample done", "Stock edit", "Sample issue add", "New entry stock",
//  "Deleted: <name>"
function buildNotifTitle(entry: any, actionLabel: string): string {
  const type = String(entry?.entry_type || "").toLowerCase();
  const word = TYPE_WORD[type] || (type ? type.charAt(0).toUpperCase() + type.slice(1) : "Entry");
  const isIssue = type === "sample" || type === "inspection" || type === "ship";
  const isStock = type === "recv" || type === "stock";

  if (actionLabel === "updated" || actionLabel === "edit") {
    const rs = isIssue ? returnStatus(entry?.remarks) : null;
    if (rs === "returned") return `Return ${word.toLowerCase()} done`;
    if (rs === "partial_returned") return `Return ${word.toLowerCase()} partial`;
    return isIssue ? `${word} issue edit` : `${word} edit`;
  }
  if (actionLabel === "added") {
    if (isIssue) return `${word} issue done`;
    if (isStock) return `New entry stock`;
    return `${word} add`;
  }
  if (actionLabel === "add-row") {
    return isIssue ? `${word} issue add` : `${word} add`;
  }
  return `${word} ${actionLabel}`;
}

async function fanoutNotifications(sb: any, entry: any, rows: any[], entryId: string, actorId: string, actionLabel = "updated") {
  try {
    const { data: buyerRow } = await sb.from("buyers").select("name, unit_id").eq("id", entry.buyer_id).maybeSingle();
    const { data: unitRow } = buyerRow?.unit_id
      ? await sb.from("units").select("name").eq("id", buyerRow.unit_id).maybeSingle()
      : { data: null as any };
    const { data: actor } = await sb.from("users").select("name, unit_id").eq("id", actorId).maybeSingle();
    let actorUnitName: string | null = null;
    if (actor?.unit_id) {
      const { data: au } = await sb.from("units").select("name").eq("id", actor.unit_id).maybeSingle();
      actorUnitName = au?.name || null;
    }
    const actorLabel = actor?.name ? `${actor.name}${actorUnitName ? ` · ${actorUnitName}` : ""}` : "Someone";
    const { data: globalRecipients } = await sb.from("users")
      .select("id")
      .in("role", ["management", "admin", "super_admin"])
      .eq("is_active", true).eq("is_deleted", false);
    let unitManagers: { id: string }[] = [];
    if (buyerRow?.unit_id) {
      const { data } = await sb.from("users")
        .select("id")
        .eq("role", "store_manager")
        .eq("unit_id", buyerRow.unit_id)
        .eq("is_active", true).eq("is_deleted", false);
      unitManagers = data || [];
    }
    const seen = new Set<string>();
    const recipients = [...(globalRecipients || []), ...unitManagers].filter((r: any) => {
      if (seen.has(r.id) || r.id === actorId) return false;
      seen.add(r.id); return true;
    });
    const totalCtn = rows.reduce((s: number, r: any) => s + (Number(r.cartons) || 0), 0);
    const totalPcs = rows.reduce((s: number, r: any) => s + ((Number(r.cartons) || 0) * (Number(r.pcs_per_ctn) || 0)), 0);
    const title = `${buildNotifTitle(entry, actionLabel)} · ${buyerRow?.name || "Buyer"}${unitRow?.name ? ` · ${unitRow.name}` : ""}`;
    const bodyText = `By ${actorLabel} — ${totalCtn} CTN / ${totalPcs.toLocaleString()} pcs${entry.po_no ? ` · PO ${entry.po_no}` : ""}${entry.style ? ` · ${entry.style}` : ""}`;
    const rowsToInsert = (recipients || []).map((r: any) => ({
      user_id: r.id, title, body: bodyText, entry_id: entryId, is_read: false,
    }));
    if (rowsToInsert.length) await sb.from("notifications").insert(rowsToInsert);
  } catch (notifyErr) {
    console.error("notify error", notifyErr);
  }
}

// Notifies management/unit managers when something is deleted, naming what was deleted.
async function fanoutDeleteNotification(sb: any, table: string, record: any, actorId: string) {
  try {
    if (!record) return;
    let unitId: string | null = null;
    let what = "";
    if (table === "carton_entries") {
      const { data: buyerRow } = record.buyer_id
        ? await sb.from("buyers").select("name, unit_id").eq("id", record.buyer_id).maybeSingle()
        : { data: null as any };
      unitId = buyerRow?.unit_id || null;
      const type = String(record.entry_type || "").toLowerCase();
      const word = TYPE_WORD[type] || "Entry";
      const isIssue = type === "sample" || type === "inspection" || type === "ship";
      what = `${word}${isIssue ? " issue" : " entry"}${buyerRow?.name ? ` · ${buyerRow.name}` : ""}${record.po_no ? ` · PO ${record.po_no}` : ""}${record.style ? ` · ${record.style}` : ""}${record.si_no ? ` · SI ${record.si_no}` : ""}`;
    } else if (table === "buyers") {
      unitId = record.unit_id || null;
      what = `Buyer · ${record.name || "Unknown"}`;
    } else if (table === "units") {
      unitId = record.id || null;
      what = `Unit/Office · ${record.name || "Unknown"}`;
    } else if (table === "users") {
      unitId = record.unit_id || null;
      what = `Access user · ${record.name || "Unknown"}`;
    } else {
      what = table;
    }

    const { data: actor } = await sb.from("users").select("name").eq("id", actorId).maybeSingle();
    const { data: globalRecipients } = await sb.from("users")
      .select("id")
      .in("role", ["management", "admin", "super_admin"])
      .eq("is_active", true).eq("is_deleted", false);
    let unitManagers: { id: string }[] = [];
    if (unitId) {
      const { data } = await sb.from("users")
        .select("id")
        .eq("role", "store_manager")
        .eq("unit_id", unitId)
        .eq("is_active", true).eq("is_deleted", false);
      unitManagers = data || [];
    }
    const seen = new Set<string>();
    const recipients = [...(globalRecipients || []), ...unitManagers].filter((r: any) => {
      if (seen.has(r.id) || r.id === actorId) return false;
      seen.add(r.id); return true;
    });
    const rowsToInsert = recipients.map((r: any) => ({
      user_id: r.id,
      title: `Deleted: ${what}`,
      body: `By ${actor?.name || "Someone"} — this data was deleted`,
      entry_id: table === "carton_entries" ? record.id : null,
      is_read: false,
    }));
    if (rowsToInsert.length) await sb.from("notifications").insert(rowsToInsert);
  } catch (e) {
    console.error("delete notify error", e);
  }
}


serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });

  try {
    const url = Deno.env.get("SUPABASE_URL")!;
    const key = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
    const superAdminId = Deno.env.get("ADMIN_ID") || "01838047391";
    const sb = createClient(url, key);

    const body = await req.json();
    const { action, table, data } = body;

    // Warm-up ping: keeps the function instance hot so the first real save is fast
    if (action === "ping") return json({ ok: true });

    // Bootstrap super admin (only for the sole configured super admin access id)
    if (action === "bootstrap-super-admin") {
      if (body.accessId !== superAdminId) return json({ error: "Not authorized" }, 403);
      const upsert = await sb
        .from("users")
        .upsert(
          {
            access_id: superAdminId,
            name: "Super Admin",
            role: "super_admin",
            is_active: true,
            perm_add: true,
            perm_add_buyer: true,
            perm_edit: true,
            perm_delete: true,
            perm_print: true,
            perm_excel: true,
            perm_delete_history: true,
            perm_clear_notifications: true,
            perm_issue: true,
            perm_undo_return: true,
          },
          { onConflict: "access_id" }
        )
        .select()
        .single();
      if (upsert.error) return json({ error: safeError("bootstrap", upsert.error) }, 400);
      return json({ data: upsert.data, token: await signSession(upsert.data.id) });
    }

    // Sign in with an Access ID (the users table is not readable from the browser)
    if (action === "login") {
      const accessId = typeof body.accessId === "string" ? body.accessId.trim() : "";
      if (!accessId || accessId.length > 64) return json({ error: "Enter your Access ID" }, 400);
      const { data: profile, error } = await sb
        .from("users").select("*")
        .eq("access_id", accessId).eq("is_deleted", false).maybeSingle();
      if (error) return json({ error: safeError("login", error) }, 400);
      if (!profile) return json({ error: "Access ID not found." }, 404);
      if (!profile.is_active) return json({ error: "Account disabled. Contact admin." }, 403);
      const { data: ub } = await sb.from("user_buyers").select("buyer_id").eq("user_id", profile.id);
      return json({
        data: { ...profile, buyer_ids: (ub || []).map((r: any) => r.buyer_id) },
        token: await signSession(profile.id),
      });
    }

    // ---- Everything below requires a valid signed session token -------------
    const sessionUserId = await verifySession(body.token);
    if (!sessionUserId) return json({ error: "Session expired. Please sign in again." }, 401);
    const userId = sessionUserId;
    const { data: caller, error: callerErr } = await sb
      .from("users")
      .select("id, role, perm_add, perm_edit, perm_delete, perm_issue, perm_undo_return, perm_delete_history, unit_id, is_active, is_deleted")
      .eq("id", userId)
      .maybeSingle();
    if (callerErr || !caller || caller.is_deleted || !caller.is_active)
      return json({ error: "Not authorized" }, 403);
    const isAdmin = caller.role === "super_admin" || caller.role === "admin";
    const isManagement = isAdmin || caller.role === "management";
    const issueTypes = new Set(["ship", "sample", "inspection"]);

    // Buyer ids the caller may see (store users are limited to assigned buyers)
    const callerBuyerIds = async (): Promise<string[] | null> => {
      if (isManagement) return null; // null = all
      if (caller.role === "store_manager") {
        if (!caller.unit_id) return [];
        const { data } = await sb.from("buyers").select("id").eq("unit_id", caller.unit_id).eq("is_deleted", false);
        return (data || []).map((b: any) => b.id);
      }
      const { data } = await sb.from("user_buyers").select("buyer_id").eq("user_id", caller.id);
      return (data || []).map((r: any) => r.buyer_id);
    };

    // Record login audit info (time / browser / device / OS) for the caller only
    if (action === "record-login") {
      const info = body.loginInfo || {};
      const clip = (v: unknown) => (typeof v === "string" ? v.slice(0, 120) : null);
      const upd = await sb.from("users").update({
        last_login_at: new Date().toISOString(),
        last_login_browser: clip(info.browser),
        last_login_device: clip(info.device),
        last_login_os: clip(info.os),
      }).eq("id", caller.id);
      if (upd.error) return json({ error: safeError("record-login", upd.error) }, 400);
      return json({ ok: true });
    }

    // Refresh the signed-in user's own profile
    if (action === "get-user") {
      const { data: profile } = await sb.from("users").select("*").eq("id", caller.id).maybeSingle();
      if (!profile) return json({ error: "Not found" }, 404);
      const { data: ub } = await sb.from("user_buyers").select("buyer_id").eq("user_id", caller.id);
      return json({ data: { ...profile, buyer_ids: (ub || []).map((r: any) => r.buyer_id) } });
    }

    // Full user records (access IDs, phone, login audit) — admins only
    if (action === "list-users") {
      if (!isAdmin) return json({ error: "Admins only" }, 403);
      const { data, error } = await sb.from("users").select("*").order("created_at", { ascending: false });
      if (error) return json({ error: safeError("list-users", error) }, 400);
      return json({ data: data || [] });
    }

    // ---- Scoped reads (tables are not readable with the browser key) -------

    // Everything the app needs to render, scoped to what the caller may see
    if (action === "sync-all") {
      const allowedBuyerIds = await callerBuyerIds();
      const [unitsRes, buyersRes, dirRes, ubRes, notifRes] = await Promise.all([
        sb.from("units").select("*").eq("is_deleted", false),
        sb.from("buyers").select("*").eq("is_deleted", false),
        sb.from("users").select("id, name, role, unit_id, destination, is_active, is_deleted, last_login_at").eq("is_deleted", false),
        sb.from("user_buyers").select("*"),
        sb.from("notifications").select("*").eq("user_id", caller.id).order("created_at", { ascending: false }).limit(100),
      ]);

      let buyers = buyersRes.data || [];
      let units = unitsRes.data || [];
      if (allowedBuyerIds) {
        const allowed = new Set(allowedBuyerIds);
        buyers = buyers.filter((b: any) => allowed.has(b.id));
        const unitIds = new Set(buyers.map((b: any) => b.unit_id).concat(caller.unit_id ? [caller.unit_id] : []));
        units = units.filter((u: any) => unitIds.has(u.id));
      }
      const buyerIdList = buyers.map((b: any) => b.id);

      let entries: any[] = [];
      let rows: any[] = [];
      if (buyerIdList.length) {
        const entriesRes = await sb.from("carton_entries").select("*").eq("is_deleted", false).in("buyer_id", buyerIdList);
        entries = entriesRes.data || [];
        const entryIds = entries.map((e: any) => e.id);
        for (let i = 0; i < entryIds.length; i += 500) {
          const chunk = entryIds.slice(i, i + 500);
          const r = await sb.from("carton_rows").select("*").in("entry_id", chunk);
          rows = rows.concat(r.data || []);
        }
      }

      // Only management/admins get the user directory; others just get themselves
      const directory = isManagement
        ? (dirRes.data || [])
        : (dirRes.data || []).filter((u: any) => u.id === caller.id);
      const userBuyers = isManagement
        ? (ubRes.data || [])
        : (ubRes.data || []).filter((r: any) => r.user_id === caller.id);

      return json({
        data: {
          units,
          buyers,
          carton_entries: entries,
          carton_rows: rows,
          users: directory,
          user_buyers: userBuyers,
          notifications: notifRes.data || [],
        },
      });
    }

    // The caller's own notifications
    if (action === "notif-list") {
      const { data, error } = await sb
        .from("notifications")
        .select("id, title, body, is_read, created_at, entry_id")
        .eq("user_id", caller.id)
        .order("created_at", { ascending: false })
        .limit(Math.min(Number(body.limit) || 20, 100));
      if (error) return json({ error: safeError("notif-list", error) }, 400);
      return json({ data: data || [] });
    }

    // Resolve where a notification should navigate to
    if (action === "entry-locate") {
      if (!isValidUuid(body.entryId)) return json({ error: "Invalid entry" }, 400);
      const { data: entry } = await sb
        .from("carton_entries")
        .select("id, buyer_id, entry_type")
        .eq("id", body.entryId)
        .maybeSingle();
      if (!entry) return json({ data: null });
      const allowedBuyerIds = await callerBuyerIds();
      if (allowedBuyerIds && !allowedBuyerIds.includes(entry.buyer_id)) return json({ data: null });
      const { data: buyer } = await sb.from("buyers").select("id, unit_id").eq("id", entry.buyer_id).maybeSingle();
      return json({ data: { ...entry, unit_id: buyer?.unit_id || null } });
    }

    // Update history for one entry
    if (action === "entry-history") {
      if (!isValidUuid(body.entryId)) return json({ error: "Invalid entry" }, 400);
      const { data: entry } = await sb.from("carton_entries").select("buyer_id").eq("id", body.entryId).maybeSingle();
      const allowedBuyerIds = await callerBuyerIds();
      if (!entry || (allowedBuyerIds && !allowedBuyerIds.includes(entry.buyer_id)))
        return json({ error: "Not authorized" }, 403);
      const { data, error } = await sb
        .from("activity_log")
        .select("id, action, created_at, user_id, meta")
        .eq("entity_type", "carton_entries")
        .eq("entity_id", body.entryId)
        .order("created_at", { ascending: false });
      if (error) return json({ error: safeError("entry-history", error) }, 400);
      return json({ data: data || [] });
    }

    // Delete history rows (single event, or all events for one entry)
    if (action === "history-delete") {
      if (!isAdmin && !caller.perm_delete_history) return json({ error: "No permission" }, 403);
      let r;
      if (isValidUuid(body.eventId)) {
        r = await sb.from("activity_log").delete().eq("id", body.eventId);
      } else if (isValidUuid(body.entryId)) {
        r = await sb.from("activity_log").delete().eq("entity_type", "carton_entries").eq("entity_id", body.entryId);
      } else {
        return json({ error: "Nothing to delete" }, 400);
      }
      if (r.error) return json({ error: safeError("history-delete", r.error) }, 400);
      return json({ ok: true });
    }

    // Stock / entry data for one buyer (used by the carton entry form)
    if (action === "buyer-entries") {
      if (!isValidUuid(body.buyerId)) return json({ error: "Invalid buyer" }, 400);
      const allowedBuyerIds = await callerBuyerIds();
      if (allowedBuyerIds && !allowedBuyerIds.includes(body.buyerId)) return json({ error: "Not authorized" }, 403);
      const [entriesRes, buyerRes] = await Promise.all([
        sb.from("carton_entries")
          .select("id, si_no, entry_type, entry_date, po_no, style, is_deleted, buyer_id, carton_rows(id, cartons, pcs_per_ctn, location, rack)")
          .eq("buyer_id", body.buyerId)
          .eq("is_deleted", false),
        sb.from("buyers").select("id, unit_id, is_deleted").eq("id", body.buyerId).maybeSingle(),
      ]);
      if (entriesRes.error) return json({ error: safeError("buyer-entries", entriesRes.error) }, 400);
      return json({ data: { entries: entriesRes.data || [], buyer: buyerRes.data || null } });
    }

    // Admin console lists (units, buyers, recycle bin)
    if (action === "admin-lists") {
      if (!isManagement) return json({ error: "Not authorized" }, 403);
      const [units, buyers, deletedEntries, deletedBuyers, userBuyers] = await Promise.all([
        sb.from("units").select("*").order("name"),
        sb.from("buyers").select("id, name, unit_id, is_deleted").order("name"),
        sb.from("carton_entries")
          .select("id, si_no, entry_type, entry_date, buyer_id, remarks, created_at")
          .eq("is_deleted", true)
          .order("created_at", { ascending: false }),
        sb.from("buyers").select("id, name, unit_id").eq("is_deleted", true).order("name"),
        sb.from("user_buyers").select("user_id, buyer_id"),
      ]);
      return json({
        data: {
          units: units.data || [],
          buyers: (buyers.data || []).filter((b: any) => !b.is_deleted),
          deleted_entries: deletedEntries.data || [],
          deleted_buyers: deletedBuyers.data || [],
          user_buyers: userBuyers.data || [],
        },
      });
    }

    // Notification maintenance for the caller's own rows
    if (action === "notif-read-all" || action === "notif-delete" || action === "notif-clear") {
      let r;
      if (action === "notif-read-all") {
        r = await sb.from("notifications").update({ is_read: true }).eq("user_id", caller.id).eq("is_read", false);
      } else if (action === "notif-delete") {
        if (!isValidUuid(body.id)) return json({ error: "id required" }, 400);
        r = await sb.from("notifications").delete().eq("id", body.id).eq("user_id", caller.id);
      } else {
        r = await sb.from("notifications").delete().eq("user_id", caller.id);
      }
      if (r.error) return json({ error: safeError("notif-maintenance", r.error) }, 400);
      return json({ ok: true });
    }




    // Bulk soft-delete / restore / purge for Recycle Bin
    if (action === "bulk-soft-delete" || action === "bulk-restore" || action === "bulk-purge") {
      const bulkTables = ["units", "users", "buyers", "carton_entries"];
      if (!bulkTables.includes(table)) return json({ error: "Invalid table" }, 400);
      if (!isAdmin && !caller.perm_delete) return json({ error: "No permission" }, 403);
      if ((action === "bulk-restore" || action === "bulk-purge") && !isAdmin) return json({ error: "Admins only" }, 403);
      if (table === "users" && !isAdmin) return json({ error: "Only admins can manage users" }, 403);
      const ids: string[] = Array.isArray(body.ids) ? body.ids : [];
      if (!ids.length) return json({ data: [] });
      let r;
      let snaps: any[] = [];
      if (action !== "bulk-restore") {
        const { data } = await sb.from(table).select("*").in("id", ids);
        snaps = data || [];
      }
      if (action === "bulk-soft-delete") r = await sb.from(table).update({ is_deleted: true }).in("id", ids);
      else if (action === "bulk-restore") r = await sb.from(table).update({ is_deleted: false }).in("id", ids);
      else r = await sb.from(table).delete().in("id", ids);
      if (r.error) return json({ error: safeError(action, r.error) }, 400);
      for (const snap of snaps.slice(0, 20)) {
        await fanoutDeleteNotification(sb, table, snap, userId);
      }
      return json({ data: { count: ids.length } });
    }

    // Full data export (admins only)
    if (action === "export-all") {
      if (!isAdmin) return json({ error: "Admins only" }, 403);
      const [units, buyers, users, user_buyers, entries, rows, activity_log] = await Promise.all([
        sb.from("units").select("*"),
        sb.from("buyers").select("*"),
        sb.from("users").select("*"),
        sb.from("user_buyers").select("*"),
        sb.from("carton_entries").select("*"),
        sb.from("carton_rows").select("*"),
        sb.from("activity_log").select("*"),
      ]);
      return json({
        data: {
          exported_at: new Date().toISOString(),
          version: 1,
          units: units.data || [],
          buyers: buyers.data || [],
          users: users.data || [],
          user_buyers: user_buyers.data || [],
          carton_entries: entries.data || [],
          carton_rows: rows.data || [],
          activity_log: activity_log.data || [],
        },
      });
    }

    // Full data import (super admin only). Upserts by id; does not delete existing rows.
    if (action === "import-all") {
      if (caller.role !== "super_admin") return json({ error: "Super admin only" }, 403);
      const payload = body.payload || {};
      const order = ["units", "buyers", "users", "user_buyers", "carton_entries", "carton_rows", "activity_log"] as const;
      const summary: Record<string, number> = {};
      for (const t of order) {
        const rows = Array.isArray(payload[t]) ? payload[t] : [];
        if (!rows.length) { summary[t] = 0; continue; }
        // Chunk to avoid payload limits
        for (let i = 0; i < rows.length; i += 500) {
          const chunk = rows.slice(i, i + 500).map((row: Record<string, unknown>) =>
            t === "carton_rows" ? cleanCartonRowForWrite(row) : row
          );
          const r = await sb.from(t).upsert(chunk, { onConflict: "id" });
          if (r.error) return json({ error: `${t}: ${safeError("import", r.error)}` }, 400);
        }
        summary[t] = rows.length;
      }
      return json({ data: summary });
    }

    // Carton entry composite operations
    if (action === "create-entry") {
      const isIssue = issueTypes.has(body.entry?.entry_type);
      const allowed = isAdmin || (isIssue ? caller.perm_issue : caller.perm_add);
      if (!allowed) return json({ error: isIssue ? "No permission to issue" : "No permission to add" }, 403);
      const entry = { ...body.entry, created_by: userId };
      const rows = (body.rows || []) as Record<string, unknown>[];

      // Duplicate SI No prevention is only for manual/base entry types.
      // Issue entries intentionally inherit the parent SI No, and recv/stock upsert by PO+Style.
      if (entry.si_no && entry.buyer_id && entry.entry_type !== "recv" && entry.entry_type !== "stock" && !issueTypes.has(entry.entry_type)) {
        const dup = await sb.from("carton_entries")
          .select("id")
          .eq("buyer_id", entry.buyer_id)
          .eq("is_deleted", false)
          .eq("si_no", entry.si_no)
          .maybeSingle();
        if (dup.data?.id) {
          return json({ error: `Duplicate SI No "${entry.si_no}" already exists for this buyer` }, 400);
        }
      }


      // For recv/stock entries: one row per (buyer_id, po_no, style). If exists, update instead.
      if ((entry.entry_type === "recv" || entry.entry_type === "stock") && entry.buyer_id) {
        const existing = await sb.from("carton_entries")
          .select("id")
          .eq("buyer_id", entry.buyer_id)
          .eq("is_deleted", false)
          .in("entry_type", ["recv", "stock"])
          .eq("po_no", entry.po_no ?? "")
          .eq("style", entry.style ?? "")
          .maybeSingle();
        if (existing.data?.id) {
          // snapshot previous rows for history
          const { data: prevRows } = await sb.from("carton_rows").select("*").eq("entry_id", existing.data.id);
          const { data: prevEntry } = await sb.from("carton_entries").select("*").eq("id", existing.data.id).maybeSingle();
          const upd = await sb.from("carton_entries").update(entry).eq("id", existing.data.id).select().single();
          if (upd.error) return json({ error: safeError(action, upd.error) }, 400);
          const stamped = rows.map((r: any) => cleanCartonRowForWrite(r, existing.data.id));
          let savedRows: any[] = [];
          if (stamped.length) {
            const insRows = await sb.from("carton_rows").insert(stamped).select();
            if (insRows.error) return json({ error: safeError(action, insRows.error) }, 400);
            savedRows = [...(prevRows || []), ...(insRows.data || [])];
          } else {
            savedRows = prevRows || [];
          }
          await sb.from("activity_log").insert({
            entity_type: "carton_entries", entity_id: existing.data.id,
            action: rowActionLabel(prevRows || [], savedRows), user_id: userId,
            meta: { before: { entry: prevEntry, rows: prevRows || [] }, after: { entry: upd.data, rows: savedRows } },
          });
          await fanoutNotifications(sb, entry, rows, existing.data.id, userId, "add-row");
          return json({ data: upd.data, rows: savedRows });
        }
      }

      const insEntry = await sb.from("carton_entries").insert(entry).select().single();
      if (insEntry.error) return json({ error: safeError(action, insEntry.error) }, 400);
      const stamped = rows.map((r: any) => cleanCartonRowForWrite(r, insEntry.data.id));
      let savedRows: any[] = [];
      if (stamped.length) {
        const insRows = await sb.from("carton_rows").insert(stamped).select();
        if (insRows.error) return json({ error: safeError(action, insRows.error) }, 400);
        savedRows = insRows.data || [];
      }
      await sb.from("activity_log").insert({
        entity_type: "carton_entries", entity_id: insEntry.data.id,
        action: "create", user_id: userId,
        meta: { before: null, after: { entry: insEntry.data, rows: savedRows } },
      });
      // Mirror issue creation onto the parent recv/stock row so it shows in that row's Update History
      if (isIssue && entry.buyer_id) {
        const { data: parent } = await sb.from("carton_entries")
          .select("id")
          .eq("buyer_id", entry.buyer_id)
          .eq("is_deleted", false)
          .in("entry_type", ["recv", "stock"])
          .eq("po_no", entry.po_no ?? "")
          .eq("style", entry.style ?? "")
          .maybeSingle();
        if (parent?.id) {
          await sb.from("activity_log").insert({
            entity_type: "carton_entries", entity_id: parent.id,
            action: `issue-${entry.entry_type}`, user_id: userId,
            meta: { before: null, after: { entry: insEntry.data, rows: savedRows }, linked_entry_id: insEntry.data.id },
          });
        }
      }
      await fanoutNotifications(sb, entry, rows, insEntry.data.id, userId, "added");
      return json({ data: insEntry.data, rows: savedRows });
    }


    if (action === "update-entry") {
      const isIssueUpd = issueTypes.has(body.entry?.entry_type);
      const allowedUpd = isAdmin || caller.perm_edit || (isIssueUpd && caller.perm_issue);
      if (!allowedUpd) return json({ error: "No permission to edit" }, 403);
      const { data: prevRows } = await sb.from("carton_rows").select("*").eq("entry_id", body.entryId);
      const { data: prevEntry } = await sb.from("carton_entries").select("*").eq("id", body.entryId).maybeSingle();
      const upd = await sb.from("carton_entries").update(body.entry).eq("id", body.entryId).select().single();
      if (upd.error) return json({ error: safeError(action, upd.error) }, 400);
      await sb.from("carton_rows").delete().eq("entry_id", body.entryId);
      const usedPrev2 = new Set<string>();
      const rows = (body.rows || []).map((r: any) => {
        let match = r?.id ? (prevRows || []).find((p: any) => p.id === r.id && !usedPrev2.has(p.id)) : null;
        if (!match) {
          match = (prevRows || []).find((p: any) => !usedPrev2.has(p.id)
            && (p.location || "") === (r.location || "")
            && (p.rack || "") === (r.rack || "")
            && Number(p.pcs_per_ctn || 0) === Number(r.pcs_per_ctn || 0)
            && Number(p.cartons || 0) === Number(r.cartons || 0));
        }
        if (match?.id) usedPrev2.add(match.id);
        const changed = match ? !isSameCartonRow(match, r) : true;
        return cleanCartonRowForWrite(r, body.entryId, match?.created_at, match?.updated_at || match?.created_at, changed ? new Date().toISOString() : undefined);
      });
      let savedRows: any[] = [];
      if (rows.length) {
        const insRows = await sb.from("carton_rows").insert(rows).select();
        if (insRows.error) return json({ error: safeError(action, insRows.error) }, 400);
        savedRows = insRows.data || [];
      }
      await sb.from("activity_log").insert({
        entity_type: "carton_entries", entity_id: body.entryId,
        action: rowActionLabel(prevRows || [], savedRows), user_id: userId,
        meta: { before: { entry: prevEntry, rows: prevRows || [] }, after: { entry: upd.data, rows: savedRows } },
      });
      // Mirror issue updates onto parent recv/stock row
      if (issueTypes.has(upd.data?.entry_type) && upd.data?.buyer_id) {
        const { data: parent } = await sb.from("carton_entries")
          .select("id")
          .eq("buyer_id", upd.data.buyer_id)
          .eq("is_deleted", false)
          .in("entry_type", ["recv", "stock"])
          .eq("po_no", upd.data.po_no ?? "")
          .eq("style", upd.data.style ?? "")
          .maybeSingle();
        if (parent?.id && parent.id !== body.entryId) {
          await sb.from("activity_log").insert({
            entity_type: "carton_entries", entity_id: parent.id,
            action: `update-${upd.data.entry_type}`, user_id: userId,
            meta: { before: { entry: prevEntry, rows: prevRows || [] }, after: { entry: upd.data, rows: savedRows }, linked_entry_id: body.entryId },
          });
        }
      }
      await fanoutNotifications(sb, upd.data, body.rows || [], body.entryId, userId);
      return json({ data: upd.data, rows: savedRows });
    }


    // Generic CRUD
    const allowedTables = ["units", "users", "buyers", "carton_entries", "carton_rows", "user_buyers"];
    if (!allowedTables.includes(table)) return json({ error: "Invalid table" }, 400);

    // Permission gates
    if (action === "insert" && !isAdmin && !caller.perm_add) return json({ error: "No permission to add" }, 403);
    if (action === "update" && !isAdmin && !caller.perm_edit && !caller.perm_issue && !caller.perm_undo_return)
      return json({ error: "No permission to edit" }, 403);
    if ((action === "delete" || action === "soft-delete" || action === "purge") && !isAdmin && !caller.perm_delete)
      return json({ error: "No permission to delete" }, 403);
    if ((action === "restore" || action === "purge") && !isAdmin)
      return json({ error: "Admins only" }, 403);
    // Only super admin / admin can manage users
    if (table === "users" && !isAdmin)
      return json({ error: "Only admins can manage users" }, 403);

    let result;
    switch (action) {
      case "insert": {
        // Extract buyer_ids for user creation
        const buyerIds: string[] | undefined = table === "users" ? data.buyer_ids : undefined;
        const insertData = table === "users" ? (() => { const { buyer_ids, ...rest } = data; return rest; })() : data;
        result = await sb.from(table).insert(insertData).select().single();
        if (!result.error && table === "users" && buyerIds && buyerIds.length) {
          await sb.from("user_buyers").insert(
            buyerIds.map((bid) => ({ user_id: (result.data as any).id, buyer_id: bid }))
          );
        }
        break;
      }
      case "update": {
        const buyerIds: string[] | undefined = table === "users" ? data.updates?.buyer_ids : undefined;
        const updates = table === "users"
          ? (() => { const { buyer_ids, ...rest } = data.updates || {}; return rest; })()
          : (data.updates || data);
        // Snapshot for carton_entries so returns/edits show in Update History
        let prevEntrySnap: any = null; let prevRowsSnap: any[] = [];
        if (table === "carton_entries") {
          const p1 = await sb.from("carton_entries").select("*").eq("id", data.id).maybeSingle();
          const p2 = await sb.from("carton_rows").select("*").eq("entry_id", data.id);
          prevEntrySnap = p1.data; prevRowsSnap = p2.data || [];
        }
        result = await sb.from(table).update(updates).eq("id", data.id).select().single();
        if (!result.error && table === "users" && Array.isArray(buyerIds)) {
          await sb.from("user_buyers").delete().eq("user_id", data.id);
          if (buyerIds.length) {
            await sb.from("user_buyers").insert(buyerIds.map((bid) => ({ user_id: data.id, buyer_id: bid })));
          }
        }
        if (!result.error && table === "carton_entries" && result.data) {
          await sb.from("activity_log").insert({
            entity_type: "carton_entries", entity_id: data.id,
            action: "update", user_id: userId,
            meta: { before: { entry: prevEntrySnap, rows: prevRowsSnap }, after: { entry: result.data, rows: prevRowsSnap } },
          });
          // Mirror issue updates (returns, edits) onto the parent recv/stock row
          if (issueTypes.has(result.data.entry_type) && result.data.buyer_id) {
            const { data: parent } = await sb.from("carton_entries")
              .select("id")
              .eq("buyer_id", result.data.buyer_id)
              .eq("is_deleted", false)
              .in("entry_type", ["recv", "stock"])
              .eq("po_no", result.data.po_no ?? "")
              .eq("style", result.data.style ?? "")
              .maybeSingle();
            if (parent?.id && parent.id !== data.id) {
              await sb.from("activity_log").insert({
                entity_type: "carton_entries", entity_id: parent.id,
                action: `update-${result.data.entry_type}`, user_id: userId,
                meta: { before: { entry: prevEntrySnap, rows: prevRowsSnap }, after: { entry: result.data, rows: prevRowsSnap }, linked_entry_id: data.id },
              });
            }
          }
          try { await fanoutNotifications(sb, result.data, prevRowsSnap, data.id, userId); } catch {}
        }
        break;
      }

      case "soft-delete": {
        const { data: snap } = await sb.from(table).select("*").eq("id", data.id).maybeSingle();
        result = await sb.from(table).update({ is_deleted: true }).eq("id", data.id).select().single();
        if (!result.error) await fanoutDeleteNotification(sb, table, snap, userId);
        break;
      }
      case "restore":
        result = await sb.from(table).update({ is_deleted: false }).eq("id", data.id).select().single();
        break;
      case "delete":
      case "purge": {
        const { data: snap } = await sb.from(table).select("*").eq("id", data.id).maybeSingle();
        result = await sb.from(table).delete().eq("id", data.id);
        if (!result.error) await fanoutDeleteNotification(sb, table, snap, userId);
        break;
      }
      default:
        return json({ error: "Invalid action" }, 400);
    }

    if (result.error) return json({ error: safeError(action, result.error) }, 400);
    return json({ data: result.data ?? null });
  } catch (e) {
    console.error("admin-operations error:", e);
    return json({ error: "Something went wrong. Please try again." }, 500);
  }
});
