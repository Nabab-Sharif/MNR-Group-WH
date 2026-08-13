import { useEffect, useMemo, useRef, useState } from "react";
import {
  Link,
  useParams,
  useNavigate,
  useSearchParams,
} from "react-router-dom";
import AppHeader from "@/components/AppHeader";
import { useAuth, isAdmin } from "@/contexts/AuthContext";
import { useAppSelector } from "@/store/hooks";
import {
  adminOperation,
  fetchEntryHistory,
  deleteEntryHistory,
} from "@/services/AdminService";
import { Button } from "@/components/ui/button";
import {
  Plus,
  ChevronLeft,
  Pencil,
  Trash2,
  FileDown,
  Printer,
  MoreVertical,
  Eye,
  FlaskConical,
  ShieldCheck,
  Truck,
  Search,
  X,
  RefreshCw,
} from "lucide-react";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
  DialogFooter,
} from "@/components/ui/dialog";
import {
  DropdownMenu,
  DropdownMenuTrigger,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
} from "@/components/ui/dropdown-menu";
import { toast } from "sonner";
import CartonEntryModal from "@/components/modals/CartonEntryModal";
import SampleHistoryModal from "@/components/modals/SampleHistoryModal";
import { useConfirmDelete } from "@/components/ConfirmDeleteDialog";
import * as XLSX from "xlsx";

const parseEntryMeta = (r: string | null): Record<string, string> => {
  if (!r) return {};
  try {
    return JSON.parse(r);
  } catch {
    return {};
  }
};
const isReturned = (r: string | null) =>
  parseEntryMeta(r).status === "returned";
const getEntryActivityTime = (entry: {
  updated_at?: string | null;
  created_at?: string | null;
  entry_date?: string | null;
}) =>
  new Date(
    entry.updated_at || entry.created_at || entry.entry_date || 0,
  ).getTime();
const formatEntryUpdateLabel = (entry: {
  updated_at?: string | null;
  created_at?: string | null;
  entry_date?: string | null;
}) => {
  const raw = entry.updated_at || entry.created_at || entry.entry_date;
  if (!raw) return "No update";
  const date = new Date(raw);
  if (Number.isNaN(date.getTime())) return "No update";
  return `${date.toLocaleTimeString([], { hour: "numeric", minute: "2-digit", hour12: true })} · ${date.toLocaleDateString([], { weekday: "short" })}`;
};
const formatLastUpdatedLabel = (entry: {
  updated_at?: string | null;
  created_at?: string | null;
  entry_date?: string | null;
}) => {
  const raw = entry.updated_at || entry.created_at || entry.entry_date;
  if (!raw) return "No update";
  const date = new Date(raw);
  if (Number.isNaN(date.getTime())) return "No update";
  return date.toLocaleString();
};
const normalizeCartonRowKey = (row: Record<string, unknown>) => {
  const normalize = (v: unknown) =>
    v === undefined || v === null ? "" : String(v).trim().toLowerCase();
  return `${normalize(row.location)}|${normalize(row.rack)}|${Number(row.pcs_per_ctn) || 0}|${Number(row.cartons) || 0}|${normalize(row.remarks)}`;
};
const isSameCartonRow = (
  a: Record<string, unknown>,
  b: Record<string, unknown>,
) =>
  Number(a.cartons || 0) === Number(b.cartons || 0) &&
  Number(a.pcs_per_ctn || 0) === Number(b.pcs_per_ctn || 0) &&
  String(a.location || "").trim() === String(b.location || "").trim() &&
  String(a.rack || "").trim() === String(b.rack || "").trim() &&
  String(a.remarks || "").trim() === String(b.remarks || "").trim();
const getRowTotals = (rows: any[]) => ({
  cartons: rows.reduce((sum, row) => sum + (Number(row.cartons) || 0), 0),
  pcs: rows.reduce(
    (sum, row) =>
      sum + (Number(row.cartons) || 0) * (Number(row.pcs_per_ctn) || 0),
    0,
  ),
});
const getRowDiffs = (beforeRows: any[], afterRows: any[]) => {
  const beforeById = new Map(
    beforeRows.filter((r) => typeof r?.id === "string").map((r) => [r.id, r]),
  );
  const matchedBeforeIds = new Set<string>();
  const added: any[] = [];
  const updated: Array<{ before: any; after: any }> = [];

  afterRows.forEach((row) => {
    const id = typeof row?.id === "string" ? row.id : null;
    if (id && beforeById.has(id)) {
      const before = beforeById.get(id);
      matchedBeforeIds.add(id);
      if (!isSameCartonRow(before, row)) {
        updated.push({ before, after: row });
      }
    } else {
      const match = beforeRows.find(
        (beforeRow) =>
          !matchedBeforeIds.has(beforeRow?.id) &&
          isSameCartonRow(beforeRow, row),
      );
      if (match) {
        if (!isSameCartonRow(match, row)) {
          updated.push({ before: match, after: row });
        }
        if (typeof match?.id === "string") matchedBeforeIds.add(match.id);
      } else {
        added.push(row);
      }
    }
  });

  const removed = beforeRows.filter((row) => {
    const id = typeof row?.id === "string" ? row.id : null;
    return id
      ? !matchedBeforeIds.has(id) && !afterRows.some((r) => r?.id === id)
      : !afterRows.some((r) => isSameCartonRow(r, row));
  });

  return { added, updated, removed };
};
const getDisplayRowValue = (row: any) =>
  `${row.location || "—"} | ${row.rack || "—"} | ${Number(row.cartons) || 0} CTN | ${Number(row.pcs_per_ctn) || 0} PCS | ${row.remarks || "—"}`;
const formatCartonRowFieldValue = (value: unknown) =>
  value === undefined || value === null || value === "" ? "—" : String(value);
const cartonRowFieldDefinitions = [
  { key: "location", label: "Location" },
  { key: "rack", label: "Rack" },
  { key: "cartons", label: "CTN" },
  { key: "pcs_per_ctn", label: "PCS" },
  { key: "remarks", label: "Remarks" },
] as const;
const renderCartonRowFields = (
  row: any,
  compareRow?: any,
  highlightAll = false,
) => (
  <div className="space-y-2">
    {cartonRowFieldDefinitions.map(({ key, label }) => {
      const currentValue = formatCartonRowFieldValue(row?.[key]);
      const previousValue = compareRow
        ? formatCartonRowFieldValue(compareRow?.[key])
        : currentValue;
      const changed = highlightAll
        ? true
        : compareRow
        ? previousValue !== currentValue
        : false;
      return (
        <div
          key={key}
          className={`rounded-xl border-2 px-3 py-3 ${changed ? "border-amber-500/90 bg-amber-500/10 dark:border-amber-400 dark:bg-amber-500/20 text-foreground dark:text-foreground font-semibold shadow-sm" : "border-transparent bg-background dark:bg-slate-950/60 text-muted-foreground dark:text-muted-foreground"}`}
        >
          <div className="text-[10px] uppercase tracking-[0.18em] text-muted-foreground dark:text-muted-foreground">
            {label}
          </div>
          <div className="whitespace-pre-wrap">{currentValue}</div>
        </div>
      );
    })}
  </div>
);
const historyFieldLabels: Record<string, string> = {
  si_no: "S/L No",
  entry_date: "Date",
  challan: "Challan",
  po_no: "PO No",
  style: "Style",
  entry_type: "Entry Type",
};
const formatHistoryActionLabel = (action: string) => {
  if (!action) return "Action";
  if (action === "add carton" || action === "add-row") return "Add Carton";
  if (action === "create") return "Create Entry";
  if (action === "update") return "Update Entry";
  if (action.startsWith("issue-")) return `Issue ${action.slice(6)}`;
  if (action.startsWith("update-")) return `Update ${action.slice(7)}`;
  if (action === "delete carton") return "Delete Carton";
  return action.charAt(0).toUpperCase() + action.slice(1);
};
const getDiffLabel = (
  action: string,
  addedCount: number,
  totalBefore: any,
  totalAfter: any,
) => {
  const label = formatHistoryActionLabel(action);
  if (action === "add carton" || action === "add-row" || action === "create") {
    return `${label}: Added ${addedCount} row${addedCount === 1 ? "" : "s"} — previous total ${totalBefore.cartons} CTN / ${totalBefore.pcs} pcs, current total ${totalAfter.cartons} CTN / ${totalAfter.pcs} pcs`;
  }
  if (action === "update" || action.startsWith("update-") || action.startsWith("issue-")) {
    return `${label}: ${addedCount} changed row${addedCount === 1 ? "" : "s"} — previous total ${totalBefore.cartons} CTN / ${totalBefore.pcs} pcs, current total ${totalAfter.cartons} CTN / ${totalAfter.pcs} pcs`;
  }
  return `${label}: ${addedCount} row${addedCount === 1 ? "" : "s"} changed — previous total ${totalBefore.cartons} CTN / ${totalBefore.pcs} pcs, current total ${totalAfter.cartons} CTN / ${totalAfter.pcs} pcs`;
};
const getEffectiveIssue = (entry: {
  remarks: string | null;
  carton_rows: { cartons: number; pcs_per_ctn: number }[];
}) => {
  const meta = parseEntryMeta(entry.remarks);
  const cartons = entry.carton_rows.reduce((s, r) => s + (r.cartons || 0), 0);
  const pcs = entry.carton_rows.reduce(
    (s, r) => s + (r.cartons || 0) * (r.pcs_per_ctn || 0),
    0,
  );
  if (meta.status === "returned") return { cartons: 0, pcs: 0 };
  if (meta.status === "partial_returned") {
    return {
      cartons: Math.max(0, cartons - (Number(meta.returned_ctn) || 0)),
      pcs: Math.max(0, pcs - (Number(meta.returned_pcs) || 0)),
    };
  }
  return { cartons, pcs };
};

interface Buyer {
  id: string;
  name: string;
  unit_id: string;
}
interface Row {
  id: string;
  cartons: number;
  pcs_per_ctn: number;
  location: string | null;
  rack: string | null;
  remarks: string | null;
  created_at?: string | null;
  updated_at?: string | null;
}
interface Entry {
  id: string;
  si_no: string | null;
  entry_date: string;
  challan: string | null;
  po_no: string | null;
  style: string | null;
  entry_type: string;
  remarks: string | null;
  carton_rows: Row[];
  updated_at?: string | null;
  created_at?: string | null;
}

interface Stats {
  cartons: number;
  pcs: number;
}
interface Totals {
  recv: Stats;
  stock: Stats;
  ship: Stats;
  sample: Stats;
  inspection?: Stats;
}
const emptyStat: Stats = { cartons: 0, pcs: 0 };
const makeEmptyTotals = (): Totals => ({
  recv: { ...emptyStat },
  stock: { ...emptyStat },
  ship: { ...emptyStat },
  sample: { ...emptyStat },
  inspection: { ...emptyStat },
});

const ENTRY_TYPES = [{ key: "all", label: "All PO / Styles" }];

export default function BuyerDetail() {
  const { buyerId } = useParams();
  const nav = useNavigate();
  const { user } = useAuth();
  const [searchParams, setSearchParams] = useSearchParams();
  const highlightParam = searchParams.get("highlight");
  const [highlightedId, setHighlightedId] = useState<string | null>(
    highlightParam,
  );
  const highlightRowRef = useRef<HTMLTableRowElement | null>(null);

  const buyersById = useAppSelector((s) => s.buyers.byId);
  const entriesById = useAppSelector((s) => s.carton_entries.byId);
  const rowsById = useAppSelector((s) => s.carton_rows.byId);
  const usersById = useAppSelector((s) => s.users.byId);
  const unitsById = useAppSelector((s) => s.units.byId);
  const userName = (id: string | null) => {
    if (!id) return "System";
    const u: any = usersById[id];
    if (!u) return "System";
    const unit: any = u.unit_id ? unitsById[u.unit_id] : null;
    return unit?.name ? `${u.name} · ${unit.name}` : u.name;
  };

  const [entryType, setEntryType] = useState<string>("all");
  const [search, setSearch] = useState("");
  const [fromDate, setFromDate] = useState("");
  const [toDate, setToDate] = useState("");
  const [modalOpen, setModalOpen] = useState(false);
  const [modalEntryType, setModalEntryType] = useState<string>("recv");
  const [editing, setEditing] = useState<Entry | null>(null);
  const [headerFieldsEditable, setHeaderFieldsEditable] = useState(true);
  const [locationDialogOpen, setLocationDialogOpen] = useState(false);
  const [locationEntry, setLocationEntry] = useState<Entry | null>(null);
  const [locationMode, setLocationMode] = useState<"recv" | "stock">("recv");
  const [historyDialogOpen, setHistoryDialogOpen] = useState(false);
  const [historyEntry, setHistoryEntry] = useState<Entry | null>(null);
  const [historyEvents, setHistoryEvents] = useState<
    Array<{
      id: string;
      action: string;
      created_at: string;
      user_id: string | null;
      meta: any;
    }>
  >([]);
  const [historyDetailOpen, setHistoryDetailOpen] = useState(false);
  const [selectedHistoryEvent, setSelectedHistoryEvent] = useState<{
    id: string;
    action: string;
    created_at: string;
    user_id: string | null;
    meta: any;
  } | null>(null);
  const [issueHistoryOpen, setIssueHistoryOpen] = useState(false);
  const [issueHistoryType, setIssueHistoryType] = useState<
    "sample" | "inspection" | "ship"
  >("sample");
  const [issueHistoryParent, setIssueHistoryParent] = useState<Entry | null>(
    null,
  );
  const [metricDetailOpen, setMetricDetailOpen] = useState(false);
  const [metricDetailKey, setMetricDetailKey] = useState<
    "recv" | "stock" | "sample" | "ship" | "inspection" | null
  >(null);
  const [metricDetailSearch, setMetricDetailSearch] = useState("");
  const [historySearch, setHistorySearch] = useState("");
  const [historyFrom, setHistoryFrom] = useState("");
  const [historyTo, setHistoryTo] = useState("");
  const [locationFrom, setLocationFrom] = useState("");
  const [locationTo, setLocationTo] = useState("");
  const historyPrintRef = useRef<HTMLDivElement | null>(null);
  const detailPrintRef = useRef<HTMLDivElement | null>(null);
  const locationPrintRef = useRef<HTMLDivElement | null>(null);
  const metricPrintRef = useRef<HTMLDivElement | null>(null);

  const printNode = (
    node: HTMLElement | null,
    title: string,
    meta?: string,
  ) => {
    if (!node) {
      toast.error("Nothing to print");
      return;
    }
    const w = window.open("", "_blank", "width=900,height=1000");
    if (!w) {
      toast.error("Allow pop-ups to print");
      return;
    }
    const styles = `
      @page { size: A4; margin: 0; }
      * { box-sizing: border-box; }
      body { margin: 0; font-family: Arial, Helvetica, sans-serif; font-size: 11px; color: #111827; background: #ffffff; }
      .page { padding: 12mm; }
      h1 { font-size: 15px; margin: 0; text-align: center; }
      .sub { text-align: center; font-size: 11px; margin-top: 3px; }
      .rule { border-bottom: 2px solid #111827; margin: 8px 0 12px; }
      table { width: 100%; border-collapse: collapse; }
      th, td { border: 1px solid #d1d5db; padding: 5px 7px; text-align: left; font-size: 10.5px; }
      th { background: #f3f4f6 !important; }
      button, input[type="date"], [aria-label*="Clear"] { display: none !important; }
      div[class*="overflow"] { overflow: visible !important; max-height: none !important; }
      .bg-amber-500\/10 { background-color: rgba(245, 158, 11, 0.12) !important; }
      .bg-amber-50\/80 { background-color: rgba(254, 243, 199, 0.8) !important; }
      .bg-emerald-100\/90 { background-color: rgba(16, 185, 129, 0.12) !important; }
      .bg-emerald-50\/80 { background-color: rgba(236, 253, 245, 0.8) !important; }
      .bg-red-100\/90 { background-color: rgba(248, 113, 113, 0.12) !important; }
      .bg-red-50\/80 { background-color: rgba(254, 242, 242, 0.8) !important; }
      .dark\:bg-amber-500\/20 { background-color: rgba(245, 158, 11, 0.2) !important; }
      .dark\:bg-red-500\/10 { background-color: rgba(248, 113, 113, 0.1) !important; }
      .rounded-3xl { border-radius: 1.5rem !important; }
      .border-l-4 { border-left-width: 4px !important; }
      .border-l-amber-500 { border-left-color: #f59e0b !important; }
      .border-l-emerald-500 { border-left-color: #10b981 !important; }
      .border-l-red-500 { border-left-color: #ef4444 !important; }
      .border-amber-500 { border-color: #f59e0b !important; }
      .border-transparent { border-color: transparent !important; }
      .rounded-xl { border-radius: 0.75rem !important; }
      .border-2 { border-width: 2px !important; }
      .shadow-sm { box-shadow: 0 1px 2px rgba(0,0,0,0.06) !important; }
      .bg-background { background-color: #ffffff !important; }
      .dark\:bg-slate-950\/60 { background-color: rgba(15, 23, 42, 0.6) !important; }
      .text-muted-foreground { color: #64748b !important; }
      .text-foreground { color: #111827 !important; }
    `;
    w.document.write(
      `<!DOCTYPE html><html lang="en"><head><meta charset="utf-8"><title>${title}</title><style>${styles}</style></head><body><div class="page"><h1>${title}</h1><div class="sub">${buyer?.name ? `Buyer: ${buyer.name}` : ""}</div>${meta ? `<div class="sub">${meta}</div>` : ""}<div class="rule"></div>${node.innerHTML}</div></body></html>`,
    );
    w.document.close();
    w.focus();
    setTimeout(() => w.print(), 350);
  };

  const filteredHistoryEvents = useMemo(() => {
    const q = historySearch.trim().toLowerCase();
    return historyEvents.filter((event) => {
      const day = (event.created_at || "").slice(0, 10);
      if (historyFrom && day < historyFrom) return false;
      if (historyTo && day > historyTo) return false;
      if (!q) return true;
      return `${event.action} ${userName(event.user_id)}`
        .toLowerCase()
        .includes(q);
    });
  }, [
    historyEvents,
    historySearch,
    historyFrom,
    historyTo,
    usersById,
    unitsById,
  ]);

  const { buyer, entries, totals } = useMemo(() => {
    const buyer = (buyerId ? buyersById[buyerId] : null) as Buyer | null;

    const rowsByEntry: Record<string, Row[]> = {};
    for (const r of Object.values(rowsById) as any[]) {
      (rowsByEntry[r.entry_id] ||= []).push(r);
    }

    const entries = (Object.values(entriesById) as any[])
      .filter((e) => e.buyer_id === buyerId && !e.is_deleted)
      .map((e) => ({ ...e, carton_rows: rowsByEntry[e.id] || [] }))
      .sort((a, b) => {
        // Recently updated rows float to the top, then newer entries first
        const ta = getEntryActivityTime(a);
        const tb = getEntryActivityTime(b);
        if (tb !== ta) return tb - ta;
        const da = new Date(a.entry_date || 0).getTime();
        const db = new Date(b.entry_date || 0).getTime();
        if (db !== da) return db - da;
        return (b.id || "").localeCompare(a.id || "");
      }) as Entry[];

    const t = makeEmptyTotals();
    entries.forEach((e) => {
      const cartons = e.carton_rows.reduce((s, r) => s + (r.cartons || 0), 0);
      const pcs = e.carton_rows.reduce(
        (s, r) => s + (r.cartons || 0) * (r.pcs_per_ctn || 0),
        0,
      );
      const eff = getEffectiveIssue(e);
      switch (e.entry_type) {
        case "recv":
        case "stock":
          t.recv.cartons += cartons;
          t.recv.pcs += pcs;
          t.stock.cartons += cartons;
          t.stock.pcs += pcs;
          break;
        case "ship":
          t.ship.cartons += eff.cartons;
          t.ship.pcs += eff.pcs;
          t.stock.cartons -= eff.cartons;
          t.stock.pcs -= eff.pcs;
          break;
        case "sample":
          t.sample.cartons += eff.cartons;
          t.sample.pcs += eff.pcs;
          t.stock.cartons -= eff.cartons;
          t.stock.pcs -= eff.pcs;
          break;
        case "inspection":
          t.inspection!.cartons += eff.cartons;
          t.inspection!.pcs += eff.pcs;
          t.stock.cartons -= eff.cartons;
          t.stock.pcs -= eff.pcs;
          break;
      }
    });
    return { buyer, entries, totals: t };
  }, [buyerId, buyersById, entriesById, rowsById]);

  // no-op stub: global sync keeps data fresh; kept for compatibility with existing handlers
  const load = () => {};

  // Map notification highlight (may point at an issue entry) → matching recv row id
  const targetRowId = useMemo(() => {
    if (!highlightParam) return null;
    const target: any = entriesById[highlightParam];
    if (!target) return highlightParam;
    if (target.entry_type === "recv" || target.entry_type === "stock")
      return target.id;
    // Issue entry — find its recv counterpart by (buyer_id, po_no, style)
    const match = (Object.values(entriesById) as any[]).find(
      (e) =>
        !e.is_deleted &&
        e.buyer_id === target.buyer_id &&
        (e.entry_type === "recv" || e.entry_type === "stock") &&
        (e.po_no || "") === (target.po_no || "") &&
        (e.style || "") === (target.style || ""),
    );
    return match?.id || null;
  }, [highlightParam, entriesById]);

  // Scroll to and pulse the highlighted row, then clear param and fade
  useEffect(() => {
    if (!targetRowId) return;
    setHighlightedId(targetRowId);
    const t1 = setTimeout(() => {
      highlightRowRef.current?.scrollIntoView({
        behavior: "smooth",
        block: "center",
      });
    }, 100);
    const t2 = setTimeout(() => {
      setHighlightedId(null);
      const next = new URLSearchParams(searchParams);
      next.delete("highlight");
      setSearchParams(next, { replace: true });
    }, 4000);
    return () => {
      clearTimeout(t1);
      clearTimeout(t2);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [targetRowId]);

  // Notification asked for the issue history dialog (issue done / return done)
  const historyParam = searchParams.get("history");
  useEffect(() => {
    if (!historyParam || !highlightParam || !targetRowId) return;
    const target: any = entriesById[highlightParam];
    const type = target?.entry_type;
    if (!["sample", "inspection", "ship"].includes(type)) return;
    const parent: any = entriesById[targetRowId];
    if (!parent) return;
    setIssueHistoryType(type);
    setIssueHistoryParent(parent);
    setIssueHistoryOpen(true);
    const next = new URLSearchParams(searchParams);
    next.delete("history");
    setSearchParams(next, { replace: true });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [historyParam, highlightParam, targetRowId]);

  const goodsEntries = entries.filter(
    (e) => e.entry_type === "recv" || e.entry_type === "stock",
  );
  const issueEntries = entries.filter((e) =>
    ["ship", "sample", "inspection"].includes(e.entry_type),
  );

  // For each recv entry compute issued totals matched by po_no + style (skip returned)
  const issuedFor = (e: Entry) => {
    let cartons = 0,
      pcs = 0;
    issueEntries.forEach((ie) => {
      if (isReturned(ie.remarks)) return;
      if (
        (ie.po_no || "") === (e.po_no || "") &&
        (ie.style || "") === (e.style || "")
      ) {
        cartons += ie.carton_rows.reduce((s, r) => s + (r.cartons || 0), 0);
        pcs += ie.carton_rows.reduce(
          (s, r) => s + (r.cartons || 0) * (r.pcs_per_ctn || 0),
          0,
        );
      }
    });
    return { cartons, pcs };
  };

  const filtered = [...goodsEntries]
    .filter((e) => {
      if (search) {
        const term = search.toLowerCase();
        const haystack = [e.entry_date, e.si_no, e.challan, e.po_no, e.style]
          .filter(Boolean)
          .join(" ")
          .toLowerCase();
        if (!haystack.includes(term)) return false;
      }
      if (fromDate && e.entry_date < fromDate) return false;
      if (toDate && e.entry_date > toDate) return false;
      return true;
    })
    .sort((a, b) => {
      const ta = getEntryActivityTime(a);
      const tb = getEntryActivityTime(b);
      if (tb !== ta) return tb - ta;
      const da = new Date(a.entry_date || 0).getTime();
      const db = new Date(b.entry_date || 0).getTime();
      if (db !== da) return db - da;
      return (b.id || "").localeCompare(a.id || "");
    });
  // Management + Store Manager are view-only: issue history + print only (no new issue / edit / delete / return)
  const isViewOnlyRole =
    user?.role === "management" || user?.role === "store_manager";
  const isPureManagement = isViewOnlyRole;
  const canAdd = user && !isPureManagement && (isAdmin(user) || user.perm_add);
  const canEdit =
    user && !isPureManagement && (isAdmin(user) || user.perm_edit);
  const canDelete =
    user && !isPureManagement && (isAdmin(user) || user.perm_delete);
  const canDeleteHistory =
    user && !isPureManagement && (isAdmin(user) || user.perm_delete_history);
  const canExcel = user && (isAdmin(user) || user.perm_excel);
  const canPrint = user && (isAdmin(user) || user.perm_print);
  const canIssue =
    user && !isPureManagement && (isAdmin(user) || (user as any).perm_issue);

  const { confirm: confirmDelete, dialog: confirmDeleteDialog } =
    useConfirmDelete();

  const deleteHistoryForEntry = async (entry: Entry) => {
    if (!user) return;
    if (
      !(await confirmDelete({
        title: "Delete your update history?",
        description:
          "Your update history entries for this row will be removed. Other users' history will remain untouched.",
        target: `${entry.po_no || "-"} / ${entry.style || "-"}`,
        confirmLabel: "Delete history",
        note: "History entries cannot be restored once deleted.",
      }))
    )
      return;
    try {
      await deleteEntryHistory({ entryId: entry.id });
      // refresh
      setHistoryEvents((prev) => prev.filter((ev) => ev.user_id !== user.id));
      toast.success("Your history entries deleted");
    } catch (e: any) {
      toast.error(e.message);
    }
  };

  const deleteSingleHistory = async (
    eventId: string,
    eventUserId: string | null,
  ) => {
    if (!user) return;
    if (eventUserId && eventUserId !== user.id && !isAdmin(user)) {
      toast.error("You can only delete your own history entries");
      return;
    }
    if (
      !(await confirmDelete({
        title: "Delete this history entry?",
        description: "This single update history record will be removed.",
        confirmLabel: "Delete entry",
        note: "History entries cannot be restored once deleted.",
      }))
    )
      return;
    try {
      await deleteEntryHistory({ eventId });
      setHistoryEvents((prev) => prev.filter((ev) => ev.id !== eventId));
      toast.success("History entry deleted");
    } catch (e: any) {
      toast.error(e.message);
    }
  };

  const deleteEntry = async (id: string) => {
    if (!user) return;
    const target = entries.find((e) => e.id === id);
    if (
      !(await confirmDelete({
        title: "Delete this entry?",
        description:
          "The selected carton entry will be moved to the recycle bin along with its location breakdown.",
        target: target
          ? `${target.po_no || "-"} / ${target.style || "-"}`
          : undefined,
        confirmLabel: "Delete entry",
        note: "Recoverable from Recycle Bin in the admin panel.",
      }))
    )
      return;
    try {
      await adminOperation({
        action: "soft-delete",
        table: "carton_entries",
        data: { id },
        userId: user.id,
      });
      toast.success("Deleted");
      load();
    } catch (e: any) {
      toast.error(e.message);
    }
  };

  const handleEdit = (entry: Entry, fullEdit = false) => {
    setModalEntryType(entry.entry_type);
    setEditing(entry);
    setHeaderFieldsEditable(fullEdit);
    setModalOpen(true);
  };

  const openIssueEntry = (
    entry: Entry,
    type: "sample" | "inspection" | "ship",
  ) => {
    // Default view: open the New Issue form first; user can switch to History tab from inside.
    setIssueHistoryType(type);
    setIssueHistoryParent(entry);
    setModalEntryType(type);
    setEditing({ ...entry, id: undefined } as any);
    setModalOpen(true);
  };

  const startNewIssue = () => {
    if (!issueHistoryParent) return;
    setModalEntryType(issueHistoryType);
    setEditing({ ...issueHistoryParent, id: undefined } as any);
    setIssueHistoryOpen(false);
    setModalOpen(true);
  };

  const viewIssueHistory = () => {
    if (!issueHistoryParent) return;
    setModalOpen(false);
    setIssueHistoryOpen(true);
  };

  const openIssueHistoryFor = (
    entry: Entry,
    type: "sample" | "inspection" | "ship",
  ) => {
    setIssueHistoryType(type);
    setIssueHistoryParent(entry);
    setModalOpen(false);
    setIssueHistoryOpen(true);
  };

  const editIssueFromHistory = (entry: any) => {
    setModalEntryType(issueHistoryType);
    setEditing(entry);
    setIssueHistoryOpen(false);
    setModalOpen(true);
  };

  const issueHistoryList = useMemo(() => {
    if (!issueHistoryParent) return [] as Entry[];
    return issueEntries.filter(
      (ie) =>
        ie.entry_type === issueHistoryType &&
        (ie.po_no || "") === (issueHistoryParent.po_no || "") &&
        (ie.style || "") === (issueHistoryParent.style || ""),
    );
  }, [issueEntries, issueHistoryParent, issueHistoryType]);

  // Rows for the metric detail dialog — values match exactly what each summary card shows
  const metricDetailRows = useMemo(() => {
    if (!metricDetailKey)
      return [] as Array<{
        id: string;
        entry_date: string;
        si_no: string | null;
        challan: string | null;
        po_no: string | null;
        style: string | null;
        cartons: number;
        pcs: number;
      }>;
    const map = (e: Entry, cartons: number, pcs: number) => ({
      id: e.id,
      entry_date: e.entry_date,
      si_no: e.si_no,
      challan: e.challan,
      po_no: e.po_no,
      style: e.style,
      cartons,
      pcs,
    });
    if (metricDetailKey === "recv") {
      // RECV total = all goods entries (recv + stock)
      return goodsEntries.map((e) => {
        const cartons = e.carton_rows.reduce((s, r) => s + (r.cartons || 0), 0);
        const pcs = e.carton_rows.reduce(
          (s, r) => s + (r.cartons || 0) * (r.pcs_per_ctn || 0),
          0,
        );
        return map(e, cartons, pcs);
      });
    }
    if (metricDetailKey === "stock") {
      // STOCK = received − effective issued (matched by PO + Style)
      return goodsEntries.map((e) => {
        const cartons = e.carton_rows.reduce((s, r) => s + (r.cartons || 0), 0);
        const pcs = e.carton_rows.reduce(
          (s, r) => s + (r.cartons || 0) * (r.pcs_per_ctn || 0),
          0,
        );
        let issuedCtn = 0,
          issuedPcs = 0;
        issueEntries.forEach((ie) => {
          if ((ie.po_no || "") !== (e.po_no || "")) return;
          if ((ie.style || "") !== (e.style || "")) return;
          const eff = getEffectiveIssue(ie);
          issuedCtn += eff.cartons;
          issuedPcs += eff.pcs;
        });
        return map(e, cartons - issuedCtn, pcs - issuedPcs);
      });
    }
    // sample / ship / inspection — show live (effective) issued quantity
    return issueEntries
      .filter((e) => e.entry_type === metricDetailKey)
      .map((e) => {
        const eff = getEffectiveIssue(e);
        return map(e, eff.cartons, eff.pcs);
      });
  }, [goodsEntries, issueEntries, metricDetailKey]);

  const visibleMetricDetailEntries = useMemo(() => {
    const term = metricDetailSearch.trim().toLowerCase();
    if (!term) return metricDetailRows;
    return metricDetailRows.filter((e) => {
      const haystack = [e.entry_date, e.si_no, e.challan, e.po_no, e.style]
        .filter(Boolean)
        .join(" ")
        .toLowerCase();
      return haystack.includes(term);
    });
  }, [metricDetailRows, metricDetailSearch]);

  const metricDetailTotals = useMemo(
    () => ({
      cartons: visibleMetricDetailEntries.reduce((s, r) => s + r.cartons, 0),
      pcs: visibleMetricDetailEntries.reduce((s, r) => s + r.pcs, 0),
    }),
    [visibleMetricDetailEntries],
  );

  // Jump from a metric dialog row to the matching row in the main table
  const jumpToTableRow = (rowId: string) => {
    const target: any = entriesById[rowId];
    let destId: string | null = rowId;
    if (
      target &&
      !(target.entry_type === "recv" || target.entry_type === "stock")
    ) {
      const match = (Object.values(entriesById) as any[]).find(
        (e) =>
          !e.is_deleted &&
          e.buyer_id === target.buyer_id &&
          (e.entry_type === "recv" || e.entry_type === "stock") &&
          (e.po_no || "") === (target.po_no || "") &&
          (e.style || "") === (target.style || ""),
      );
      destId = match?.id || null;
    }
    if (!destId) {
      toast.error("No matching table row for this issue");
      return;
    }
    setMetricDetailOpen(false);
    setHighlightedId(destId);
    setTimeout(() => {
      highlightRowRef.current?.scrollIntoView({
        behavior: "smooth",
        block: "center",
      });
    }, 200);
    setTimeout(() => setHighlightedId(null), 4000);
  };

  const openLocationDialog = (
    entry: Entry,
    mode: "recv" | "stock" = "recv",
  ) => {
    setLocationEntry(entry);
    setLocationMode(mode);
    setLocationDialogOpen(true);
  };

  const openHistoryDialog = async (entry: Entry) => {
    setHistoryEntry(entry);
    setHistoryDialogOpen(true);
    const { data, error } = await fetchEntryHistory(entry.id)
      .then((d: any) => ({ data: d, error: null }))
      .catch((e: any) => ({ data: null, error: e }));
    if (error) {
      toast.error("Failed to load update history");
      setHistoryEvents([]);
      return;
    }
    setHistoryEvents(data || []);
  };

  const openHistoryDetail = (event: {
    id: string;
    action: string;
    created_at: string;
    user_id: string | null;
    meta: any;
  }) => {
    setSelectedHistoryEvent(event);
    setHistoryDetailOpen(true);
  };

  const getIssueTotals = (
    entry: Entry,
    type: "sample" | "inspection" | "ship",
  ) => {
    let cartons = 0,
      pcs = 0;
    issueEntries.forEach((e) => {
      if (e.entry_type !== type) return;
      if ((e.po_no || "") !== (entry.po_no || "")) return;
      if ((e.style || "") !== (entry.style || "")) return;
      const eff = getEffectiveIssue(e);
      cartons += eff.cartons;
      pcs += eff.pcs;
    });
    return { cartons, pcs };
  };

  const printEntry = (entry: Entry) => {
    const unitName =
      (buyer?.unit_id ? (unitsById as any)[buyer.unit_id]?.name : "") ||
      "MNR Group";
    const esc = (v: unknown) =>
      String(v ?? "—").replace(
        /[&<>]/g,
        (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;" })[c] as string,
      );
    const num = (n: number) => (Number(n) || 0).toLocaleString();

    const relatedIssues = issueEntries.filter(
      (ie) =>
        (ie.po_no || "") === (entry.po_no || "") &&
        (ie.style || "") === (entry.style || ""),
    );

    type Loc = {
      recvCtn: number;
      recvPcs: number;
      sample: number;
      samplePcs: number;
      inspection: number;
      inspectionPcs: number;
      ship: number;
      shipPcs: number;
      date: string;
      racks: string[];
    };
    const newLoc = (): Loc => ({
      recvCtn: 0,
      recvPcs: 0,
      sample: 0,
      samplePcs: 0,
      inspection: 0,
      inspectionPcs: 0,
      ship: 0,
      shipPcs: 0,
      date: "",
      racks: [],
    });
    const locMap: Record<string, Loc> = {};
    // Issue rows often omit the rack, so buckets are keyed by location name only.
    // Racks are collected for display so issued qty still deducts from the right location.
    const keyOf = (row: Row) =>
      (row.location || "Unspecified").trim() || "Unspecified";
    const labelOf = (k: string) =>
      locMap[k].racks.length ? `${k} / ${locMap[k].racks.join(", ")}` : k;
    const dayOf = (v?: string | null) => (v ? String(v).slice(0, 10) : "");
    entry.carton_rows.forEach((r) => {
      const k = keyOf(r);
      locMap[k] ||= newLoc();
      locMap[k].recvCtn += r.cartons || 0;
      locMap[k].recvPcs += (r.cartons || 0) * (r.pcs_per_ctn || 0);
      const rack = r.rack?.trim();
      if (rack && !locMap[k].racks.includes(rack)) locMap[k].racks.push(rack);
      const d = dayOf(r.created_at) || dayOf(entry.entry_date);
      if (d && (!locMap[k].date || d > locMap[k].date)) locMap[k].date = d;
    });

    relatedIssues.forEach((ie) => {
      if (isReturned(ie.remarks)) return;
      const type = ie.entry_type as "sample" | "inspection" | "ship";
      const rawCtn = ie.carton_rows.reduce((s, r) => s + (r.cartons || 0), 0);
      const rawPcs = ie.carton_rows.reduce(
        (s, r) => s + (r.cartons || 0) * (r.pcs_per_ctn || 0),
        0,
      );
      const eff = getEffectiveIssue(ie);
      const ctnRatio = rawCtn > 0 ? eff.cartons / rawCtn : 0;
      const pcsRatio = rawPcs > 0 ? eff.pcs / rawPcs : 0;
      ie.carton_rows.forEach((r) => {
        const k = keyOf(r);
        locMap[k] ||= newLoc();
        const c = Math.round((r.cartons || 0) * ctnRatio);
        const p = Math.round(
          (r.cartons || 0) * (r.pcs_per_ctn || 0) * pcsRatio,
        );
        if (type === "sample") {
          locMap[k].sample += c;
          locMap[k].samplePcs += p;
        } else if (type === "inspection") {
          locMap[k].inspection += c;
          locMap[k].inspectionPcs += p;
        } else if (type === "ship") {
          locMap[k].ship += c;
          locMap[k].shipPcs += p;
        }
      });
    });

    const locKeys = Object.keys(locMap).sort((a, b) => a.localeCompare(b));
    const locTotals = locKeys.reduce(
      (acc, k) => {
        const l = locMap[k];
        acc.recvCtn += l.recvCtn;
        acc.recvPcs += l.recvPcs;
        acc.sample += l.sample;
        acc.samplePcs += l.samplePcs;
        acc.inspection += l.inspection;
        acc.inspectionPcs += l.inspectionPcs;
        acc.ship += l.ship;
        acc.shipPcs += l.shipPcs;
        return acc;
      },
      {
        recvCtn: 0,
        recvPcs: 0,
        sample: 0,
        samplePcs: 0,
        inspection: 0,
        inspectionPcs: 0,
        ship: 0,
        shipPcs: 0,
      },
    );

    const stockOf = (l: Loc) => {
      const ctn = Math.max(0, l.recvCtn - (l.sample + l.inspection + l.ship));
      const pcs = Math.max(
        0,
        l.recvPcs - (l.samplePcs + l.inspectionPcs + l.shipPcs),
      );
      return { ctn, pcs };
    };

    const breakdownRows = locKeys
      .map((k) => {
        const l = locMap[k];
        const st = stockOf(l);
        return `<tr><td>${esc(labelOf(k))}</td><td>${esc(l.date || entry.entry_date)}</td><td class="r">${num(l.recvCtn)} / ${num(l.recvPcs)}</td><td class="r">${num(l.sample)} / ${num(l.samplePcs)}</td><td class="r">${num(l.inspection)} / ${num(l.inspectionPcs)}</td><td class="r">${num(l.ship)} / ${num(l.shipPcs)}</td><td class="r accent">${num(st.ctn)} / ${num(st.pcs)}</td></tr>`;
      })
      .join("");
    const totalStockCtn = locKeys.reduce(
      (s, k) => s + stockOf(locMap[k]).ctn,
      0,
    );
    const stockLocPcs = locKeys.reduce((s, k) => s + stockOf(locMap[k]).pcs, 0);

    const stockKeys = locKeys.filter(
      (k) => stockOf(locMap[k]).ctn > 0 || stockOf(locMap[k]).pcs > 0,
    );
    const stockRows = stockKeys
      .map((k) => {
        const st = stockOf(locMap[k]);
        return `<tr><td>${esc(labelOf(k))}</td><td class="r">${num(st.ctn)}</td><td class="r">${num(st.pcs)}</td></tr>`;
      })
      .join("");

    const issueRows = relatedIssues.length
      ? relatedIssues
          .map((ie) => {
            const meta = parseEntryMeta(ie.remarks);
            const eff = getEffectiveIssue(ie);
            const status =
              meta.status === "returned"
                ? "Returned"
                : meta.status === "partial_returned"
                  ? "Partial Return"
                  : "Issued";
            const label =
              ie.entry_type === "ship"
                ? "Shipment"
                : ie.entry_type.charAt(0).toUpperCase() +
                  ie.entry_type.slice(1);
            return `<tr><td>${esc(label)}</td><td>${esc(status)}</td><td class="r">${num(eff.cartons)}</td><td class="r">${num(eff.pcs)}</td><td>${esc(ie.entry_date)}</td><td>${esc(meta.note || meta.remarks || "—")}</td></tr>`;
          })
          .join("")
      : `<tr><td colspan="6" class="c muted">No issues</td></tr>`;

    const html = `<!DOCTYPE html><html lang="en"><head><meta charset="utf-8"><title>${esc(entry.si_no || "Stock Entry")}</title>
<style>
  @page { size: A4; margin: 0; }
  * { box-sizing: border-box; }
 body { font-family: Arial, Helvetica, sans-serif; color: #111827; font-size: 11px; margin: 0; }
  .page { padding: 14mm; }
 h1 { font-size: 15px; text-align: center; margin: 0; }
  .sub { text-align: center; font-size: 11px; color: #374151; margin-top: 3px; }
  .rule { border-bottom: 2px solid #111827; margin: 10px 0 14px; }
 h2 { font-size: 14px; margin: 0 0 2px; }
  .grid { display: grid; grid-template-columns: 1fr 1fr; gap: 4px 32px; margin-bottom: 16px; }
  .f { display: flex; justify-content: space-between; gap: 12px; }
  .f span:first-child { color: #2563eb; }
  .f span:last-child { font-weight: bold; }
 h3 { font-size: 11.5px; margin: 14px 0 6px; color: #111827; }
 table { width: 100%; border-collapse: collapse; }
 th, td { border: 1px solid #d1d5db; padding: 5px 7px; text-align: left; }
 th { background: #f3f4f6; font-size: 10px; }
  .r { text-align: right; }
  .c { text-align: center; }
  .muted { color: #6b7280; font-style: italic; }
  .accent { color: #2563eb; font-weight: bold; }
 tr.total td { font-weight: bold; background: #f9fafb; }
  .note { text-align: right; font-size: 10px; font-weight: bold; color: #2563eb; margin-top: 5px; }
  .half { width: 100%; margin-left: 0; }
</style></head><body><div class="page">
  <h1>${esc(unitName)}</h1>
  <div class="sub">Buyer: ${esc(buyer?.name)}</div>
  <div class="rule"></div>
  <h2>Stock Entry — ${esc(entry.si_no || "—")}</h2>
  <div class="grid">
    <div class="f"><span>SI</span><span>${esc(entry.si_no)}</span></div>
    <div class="f"><span>Date</span><span>${esc(entry.entry_date)}</span></div>
    <div class="f"><span>Challan</span><span>${esc(entry.challan)}</span></div>
    <div class="f"><span>PO No</span><span>${esc(entry.po_no)}</span></div>
    <div class="f"><span>Style</span><span>${esc(entry.style)}</span></div>
  </div>
  <h3>Recv CTN Breakdown — by Location</h3>
  <table>
    <thead><tr><th>Location / Rack</th><th>Date</th><th class="r">Recv CTN / Pcs</th><th class="r">Sample CTN / Pcs</th><th class="r">Inspection CTN / Pcs</th><th class="r">Shipment CTN / Pcs</th><th class="r">Stock CTN / Pcs</th></tr></thead>
    <tbody>${breakdownRows || '<tr><td colspan="7" class="c muted">No location rows</td></tr>'}
      <tr class="total"><td>Total</td><td>—</td><td class="r">${num(locTotals.recvCtn)} / ${num(locTotals.recvPcs)}</td><td class="r">${num(locTotals.sample)} / ${num(locTotals.samplePcs)}</td><td class="r">${num(locTotals.inspection)} / ${num(locTotals.inspectionPcs)}</td><td class="r">${num(locTotals.ship)} / ${num(locTotals.shipPcs)}</td><td class="r">${num(totalStockCtn)} / ${num(stockLocPcs)}</td></tr>
    </tbody>
  </table>
  <div class="note">Total Recv: ${num(locTotals.recvCtn)} CTN · ${num(locTotals.recvPcs)} pcs</div>
  <h3>Stock Locations</h3>
  <table class="half">
    <thead><tr><th>Location / Rack</th><th class="r">CTN</th><th class="r">Pcs</th></tr></thead>
    <tbody>${stockRows || '<tr><td colspan="3" class="c muted">No stock</td></tr>'}
      <tr class="total"><td>Total</td><td class="r">${num(totalStockCtn)}</td><td class="r">${num(stockLocPcs)}</td></tr>
    </tbody>
  </table>
  <div class="note">Total: ${num(totalStockCtn)} CTN · ${num(stockLocPcs)} pcs</div>
  <h3>Issue Details</h3>
  <table>
    <thead><tr><th>Type</th><th>Status</th><th class="r">CTN</th><th class="r">Pcs</th><th>Date</th><th>Remarks</th></tr></thead>
    <tbody>${issueRows}</tbody>
  </table>
</div></body></html>`;

    const w = window.open("", "_blank", "width=900,height=1000");
    if (!w) {
      toast.error("Allow pop-ups to print");
      return;
    }
    w.document.write(html);
    w.document.close();
    w.focus();
    setTimeout(() => w.print(), 350);
  };

  const exportExcel = () => {
    const rows: Record<string, unknown>[] = [];
    filtered.forEach((e) => {
      e.carton_rows.forEach((r) => {
        rows.push({
          Date: e.entry_date,
          SI: e.si_no,
          Challan: e.challan,
          PO: e.po_no,
          Style: e.style,
          Qty: r.cartons,
          PcsCtn: r.pcs_per_ctn,
          Location: r.location,
          Rack: r.rack,
          Remarks: r.remarks,
        });
      });
    });
    const ws = XLSX.utils.json_to_sheet(rows);
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, entryType.toUpperCase());
    XLSX.writeFile(wb, `${buyer?.name || "buyer"}-${entryType}.xlsx`);
  };

  return (
    <div className="min-h-screen bg-background">
      <AppHeader
        title="Stock Entries"
        subtitle={buyer?.name ? `• ${buyer.name}` : "Carton Entries"}
      />
      <main className="w-full p-4 space-y-4">
        <section className="space-y-4">
          <div className="flex flex-col gap-3 lg:flex-row lg:items-end lg:justify-between">
            <div className="flex items-center gap-3">
              <Link
                to={buyer?.unit_id ? `/unit/${buyer.unit_id}` : "/"}
                className="inline-flex items-center justify-center w-9 h-9 rounded-full bg-primary/10 border border-primary text-primary hover:bg-primary/20 hover:border-primary/80 transition-colors shadow-sm"
                aria-label="Back"
                title="Back"
              >
                <ChevronLeft className="w-4 h-4" />
              </Link>
              <div>
                <p className="text-xs tracking-[0.3em] text-muted-foreground">
                  Stock Entries
                </p>
                <h1 className="font-display font-bold text-lg text-foreground">
                  {buyer?.name || "Buyer"}
                </h1>
              </div>
            </div>
            <div className="flex flex-wrap gap-2">
              {canPrint && (
                <Button
                  variant="outline"
                  size="sm"
                  className="border-primary text-primary hover:bg-primary/10"
                  onClick={() => window.print()}
                >
                  <Printer className="w-4 h-4 mr-1" /> Print
                </Button>
              )}
              {canExcel && (
                <Button
                  variant="outline"
                  size="sm"
                  className="border-primary text-primary hover:bg-primary/10"
                  onClick={exportExcel}
                >
                  <FileDown className="w-4 h-4 mr-1" /> Excel
                </Button>
              )}
              {canAdd && (
                <Button
                  size="sm"
                  variant="outline"
                  className="border-primary text-primary hover:bg-primary/10"
                  onClick={() => {
                    setModalEntryType("recv");
                    setEditing(null);
                    setHeaderFieldsEditable(true);
                    setModalOpen(true);
                  }}
                >
                  <Plus className="w-4 h-4 mr-1" /> Add Stock
                </Button>
              )}
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-5 gap-3">
            <MetricCard
              label="Recv CTN (PCS)"
              value={totals.recv}
              tint="text-emerald-400"
              onClick={() => {
                setMetricDetailKey("recv");
                setMetricDetailSearch("");
                setMetricDetailOpen(true);
              }}
            />
            <MetricCard
              label="Stock CTN (PCS)"
              value={totals.stock}
              tint="text-sky-400"
              onClick={() => {
                setMetricDetailKey("stock");
                setMetricDetailSearch("");
                setMetricDetailOpen(true);
              }}
            />
            <MetricCard
              label="Sample CTN (PCS)"
              value={totals.sample}
              tint="text-violet-400"
              onClick={() => {
                setMetricDetailKey("sample");
                setMetricDetailSearch("");
                setMetricDetailOpen(true);
              }}
            />
            <MetricCard
              label="Ship CTN (PCS)"
              value={totals.ship}
              tint="text-orange-400"
              onClick={() => {
                setMetricDetailKey("ship");
                setMetricDetailSearch("");
                setMetricDetailOpen(true);
              }}
            />
            <MetricCard
              label="Inspection CTN (PCS)"
              value={totals.inspection || { cartons: 0, pcs: 0 }}
              tint="text-pink-400"
              onClick={() => {
                setMetricDetailKey("inspection");
                setMetricDetailSearch("");
                setMetricDetailOpen(true);
              }}
            />
          </div>
        </section>

        <section className="card-surface p-4">
          <div className="flex flex-col lg:flex-row lg:items-center lg:gap-3 gap-3">
            <div className="flex-1 min-w-0 relative">
              <label className="sr-only" htmlFor="search">
                Search
              </label>
              <Search className="w-4 h-4 absolute left-4 top-1/2 -translate-y-1/2 text-muted-foreground" />
              <input
                id="search"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search SI / PO / Style"
                className="w-full rounded-2xl border border-border bg-muted pl-11 pr-10 py-3 text-sm text-foreground focus:border-primary focus:outline-none focus:ring-2 focus:ring-primary/20"
              />
              {search.trim() && (
                <button
                  type="button"
                  onClick={() => setSearch("")}
                  aria-label="Clear search"
                  className="absolute right-3 top-1/2 -translate-y-1/2 inline-flex items-center justify-center w-6 h-6 rounded-full bg-background hover:bg-destructive/10 text-muted-foreground hover:text-destructive transition-colors"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              )}
            </div>
            <div className="lg:flex-1 min-w-0 flex items-center gap-1 lg:gap-1.5 transition-all duration-200">
              <input
                type="date"
                value={fromDate}
                onChange={(e) => setFromDate(e.target.value)}
                className="flex-1 min-w-0 rounded-xl border border-border bg-muted px-1.5 lg:px-2 py-3 text-xs lg:text-sm text-foreground focus:border-primary focus:outline-none focus:ring-2 focus:ring-primary/20 transition-all duration-200"
              />
              <input
                type="date"
                value={toDate}
                onChange={(e) => setToDate(e.target.value)}
                className="flex-1 min-w-0 rounded-xl border border-border bg-muted px-1.5 lg:px-2 py-3 text-xs lg:text-sm text-foreground focus:border-primary focus:outline-none focus:ring-2 focus:ring-primary/20 transition-all duration-200"
              />
              {(search.trim() || fromDate || toDate) && (
                <button
                  type="button"
                  onClick={() => {
                    setSearch("");
                    setFromDate("");
                    setToDate("");
                  }}
                  aria-label="Clear all filters"
                  className="inline-flex items-center justify-center w-7 h-7 lg:w-8 lg:h-8 rounded border border-border bg-muted hover:bg-destructive/10 text-muted-foreground hover:text-destructive transition-colors flex-shrink-0"
                >
                  <X className="w-3.5 h-3.5 lg:w-4 lg:h-4" />
                </button>
              )}
            </div>
          </div>
        </section>

        <div className="space-y-3">
          {filtered.length === 0 ? (
            <div className="card-surface p-8 text-center text-muted-foreground">
              No entries.
            </div>
          ) : (
            <div className="card-surface p-2 sm:p-4">
              <div className="overflow-x-auto">
                <table className="w-full text-[11px] sm:text-sm border border-border/80 bg-background border-separate border-spacing-0">
                  <thead>
                    <tr className="text-left text-[10px] sm:text-xs text-muted-foreground border-b border-border/80">
                      <th className="py-2 sm:py-3 px-2 sm:px-4 border border-border/80 bg-muted/90 whitespace-nowrap">
                        Date
                      </th>
                      <th className="py-2 sm:py-3 px-2 sm:px-4 border border-border/80 bg-muted/90">
                        SI
                      </th>
                      <th className="py-2 sm:py-3 px-2 sm:px-4 border border-border/80 bg-muted/90">
                        PO No
                      </th>
                      <th className="py-2 sm:py-3 px-2 sm:px-4 border border-border/80 bg-muted/90">
                        Style
                      </th>
                      <th className="py-2 sm:py-3 px-2 sm:px-4 border border-border/80 bg-muted/90">
                        Challan
                      </th>
                      <th className="py-2 sm:py-3 px-2 sm:px-4 text-right border border-border/80 bg-muted/90">
                        Recv CTN (pcs)
                      </th>
                      <th className="py-2 sm:py-3 px-2 sm:px-4 text-right border border-border/80 bg-muted/90">
                        Stock CTN (pcs)
                      </th>
                      <th className="py-2 sm:py-3 px-2 sm:px-4 text-right border border-border/80 bg-muted/90">
                        Action
                      </th>
                    </tr>
                  </thead>
                  <tbody>
                    {filtered.map((e) => {
                      const totalCtn = e.carton_rows.reduce(
                        (s, r) => s + r.cartons,
                        0,
                      );
                      const totalPcs = e.carton_rows.reduce(
                        (s, r) => s + r.cartons * r.pcs_per_ctn,
                        0,
                      );
                      const issuedCtn =
                        getIssueTotals(e, "ship").cartons +
                        getIssueTotals(e, "sample").cartons +
                        getIssueTotals(e, "inspection").cartons;
                      const issuedPcs =
                        getIssueTotals(e, "ship").pcs +
                        getIssueTotals(e, "sample").pcs +
                        getIssueTotals(e, "inspection").pcs;
                      const stockCtn = totalCtn - issuedCtn;
                      const stockPcs = totalPcs - issuedPcs;
                      return (
                        <tr
                          key={e.id}
                          ref={
                            highlightedId === e.id ? highlightRowRef : undefined
                          }
                          className={`transition-all duration-500 border-l-4 hover:bg-primary/5 hover:shadow-md ${
                            highlightedId === e.id
                              ? "border-l-amber-400 bg-amber-300/20 ring-2 ring-amber-400/60 animate-pulse"
                              : "border-l-transparent hover:border-l-primary"
                          }`}
                        >
                          <td className="py-2 sm:py-3 px-2 sm:px-4 border border-border/80 whitespace-nowrap">
                            <button
                              type="button"
                              onClick={() => openHistoryDialog(e)}
                              className="group flex items-center gap-2 text-left text-primary hover:underline cursor-pointer transition-colors duration-200 font-semibold"
                              title={`Date: ${e.entry_date}\nLast updated: ${formatLastUpdatedLabel(e)}`}
                            >
                              <RefreshCw className="h-3.5 w-3.5 shrink-0" />
                              <span>{e.entry_date}</span>
                            </button>
                          </td>
                          <td className="py-2 sm:py-3 px-2 sm:px-4 border border-border/80">
                            {canAdd ? (
                              <a
                                className="text-primary hover:underline cursor-pointer transition-colors duration-200"
                                href="#"
                                onClick={(ev) => {
                                  ev.preventDefault();
                                  handleEdit(e);
                                }}
                              >
                                {e.si_no || "—"}
                              </a>
                            ) : (
                              <span>{e.si_no || "—"}</span>
                            )}
                          </td>
                          <td className="py-2 sm:py-3 px-2 sm:px-4 border border-border/80">
                            {canAdd ? (
                              <button
                                type="button"
                                onClick={() => handleEdit(e)}
                                className="text-primary hover:underline cursor-pointer transition-colors duration-200"
                              >
                                {e.po_no || "—"}
                              </button>
                            ) : (
                              <span>{e.po_no || "—"}</span>
                            )}
                          </td>
                          <td className="py-2 sm:py-3 px-2 sm:px-4 border border-border/80">
                            {canAdd ? (
                              <button
                                type="button"
                                onClick={() => handleEdit(e)}
                                className="text-primary hover:underline cursor-pointer transition-colors duration-200"
                              >
                                {e.style || "—"}
                              </button>
                            ) : (
                              <span>{e.style || "—"}</span>
                            )}
                          </td>

                          <td className="py-2 sm:py-3 px-2 sm:px-4 border border-border/80">
                            {e.challan || "—"}
                          </td>
                          <td className="py-2 sm:py-3 px-2 sm:px-4 text-right font-bold border border-border/80">
                            <button
                              type="button"
                              onClick={() => openLocationDialog(e, "recv")}
                              className="w-full text-right text-primary hover:underline cursor-pointer transition-colors duration-200"
                            >
                              {totalCtn}{" "}
                              <span className="text-[10px] sm:text-xs text-muted-foreground">
                                ({totalPcs.toLocaleString()})
                              </span>
                            </button>
                          </td>
                          <td className="py-2 sm:py-3 px-2 sm:px-4 text-right border border-border/80">
                            <button
                              type="button"
                              onClick={() => openLocationDialog(e, "stock")}
                              className="w-full text-right text-primary hover:underline cursor-pointer transition-colors duration-200"
                            >
                              {stockCtn}{" "}
                              <span className="text-[10px] sm:text-xs text-muted-foreground">
                                ({stockPcs.toLocaleString()})
                              </span>
                            </button>
                          </td>
                          <td className="py-3 px-4 text-right border border-border/80">
                            <DropdownMenu>
                              <DropdownMenuTrigger asChild>
                                <button className="inline-flex h-9 w-9 items-center justify-center rounded-full border border-border/60 bg-background text-muted-foreground transition-all duration-200 hover:bg-muted hover:border-primary hover:text-primary hover:scale-110 hover:shadow-md">
                                  <MoreVertical className="w-4 h-4" />
                                </button>
                              </DropdownMenuTrigger>
                              <DropdownMenuContent align="end" className="w-72">
                                <DropdownMenuLabel>
                                  Issue Actions
                                </DropdownMenuLabel>
                                {canIssue && (
                                  <>
                                    <DropdownMenuItem
                                      className="flex items-center justify-between gap-2 pr-2 cursor-pointer transition-all duration-200 hover:bg-violet-500/10"
                                      onSelect={() =>
                                        openIssueEntry(e, "sample")
                                      }
                                    >
                                      <div className="flex items-center gap-2">
                                        <FlaskConical className="h-4 w-4 text-violet-500" />
                                        <span>Issue Sample</span>
                                      </div>
                                      <span className="text-xs text-muted-foreground ml-auto font-semibold">
                                        {getIssueTotals(e, "sample").cartons} /{" "}
                                        {getIssueTotals(
                                          e,
                                          "sample",
                                        ).pcs.toLocaleString()}
                                      </span>
                                    </DropdownMenuItem>
                                    <DropdownMenuItem
                                      className="flex items-center justify-between gap-2 pr-2 cursor-pointer transition-all duration-200 hover:bg-amber-500/10"
                                      onSelect={() =>
                                        openIssueEntry(e, "inspection")
                                      }
                                    >
                                      <div className="flex items-center gap-2">
                                        <ShieldCheck className="h-4 w-4 text-amber-500" />
                                        <span>Issue Inspection</span>
                                      </div>
                                      <span className="text-xs text-muted-foreground ml-auto font-semibold">
                                        {
                                          getIssueTotals(e, "inspection")
                                            .cartons
                                        }{" "}
                                        /{" "}
                                        {getIssueTotals(
                                          e,
                                          "inspection",
                                        ).pcs.toLocaleString()}
                                      </span>
                                    </DropdownMenuItem>
                                    <DropdownMenuItem
                                      className="flex items-center justify-between gap-2 pr-2 cursor-pointer transition-all duration-200 hover:bg-sky-500/10"
                                      onSelect={() => openIssueEntry(e, "ship")}
                                    >
                                      <div className="flex items-center gap-2">
                                        <Truck className="h-4 w-4 text-sky-500" />
                                        <span>Issue Shipment</span>
                                      </div>
                                      <span className="text-xs text-muted-foreground ml-auto font-semibold">
                                        {getIssueTotals(e, "ship").cartons} /{" "}
                                        {getIssueTotals(
                                          e,
                                          "ship",
                                        ).pcs.toLocaleString()}
                                      </span>
                                    </DropdownMenuItem>
                                  </>
                                )}
                                {!canIssue && (
                                  <>
                                    <DropdownMenuItem
                                      className="flex items-center justify-between gap-2 pr-2 cursor-pointer transition-all duration-200 hover:bg-violet-500/10"
                                      onSelect={() =>
                                        openIssueHistoryFor(e, "sample")
                                      }
                                    >
                                      <div className="flex items-center gap-2">
                                        <FlaskConical className="h-4 w-4 text-violet-500" />
                                        <span>Sample History</span>
                                      </div>
                                      <span className="text-xs text-muted-foreground ml-auto font-semibold">
                                        {getIssueTotals(e, "sample").cartons} /{" "}
                                        {getIssueTotals(
                                          e,
                                          "sample",
                                        ).pcs.toLocaleString()}
                                      </span>
                                    </DropdownMenuItem>
                                    <DropdownMenuItem
                                      className="flex items-center justify-between gap-2 pr-2 cursor-pointer transition-all duration-200 hover:bg-amber-500/10"
                                      onSelect={() =>
                                        openIssueHistoryFor(e, "inspection")
                                      }
                                    >
                                      <div className="flex items-center gap-2">
                                        <ShieldCheck className="h-4 w-4 text-amber-500" />
                                        <span>Inspection History</span>
                                      </div>
                                      <span className="text-xs text-muted-foreground ml-auto font-semibold">
                                        {
                                          getIssueTotals(e, "inspection")
                                            .cartons
                                        }{" "}
                                        /{" "}
                                        {getIssueTotals(
                                          e,
                                          "inspection",
                                        ).pcs.toLocaleString()}
                                      </span>
                                    </DropdownMenuItem>
                                    <DropdownMenuItem
                                      className="flex items-center justify-between gap-2 pr-2 cursor-pointer transition-all duration-200 hover:bg-sky-500/10"
                                      onSelect={() =>
                                        openIssueHistoryFor(e, "ship")
                                      }
                                    >
                                      <div className="flex items-center gap-2">
                                        <Truck className="h-4 w-4 text-sky-500" />
                                        <span>Shipment History</span>
                                      </div>
                                      <span className="text-xs text-muted-foreground ml-auto font-semibold">
                                        {getIssueTotals(e, "ship").cartons} /{" "}
                                        {getIssueTotals(
                                          e,
                                          "ship",
                                        ).pcs.toLocaleString()}
                                      </span>
                                    </DropdownMenuItem>
                                  </>
                                )}

                                <div className="px-2 py-2">
                                  <div className="rounded-md bg-gradient-to-r from-primary/10 to-primary/5 p-2 border border-primary/30">
                                    <div className="text-xs tracking-wider text-muted-foreground font-semibold mb-1">
                                      Total Issued
                                    </div>
                                    <div className="flex items-center justify-between">
                                      <span className="text-xs sm:text-sm font-semibold text-foreground">
                                        CTN / PCS
                                      </span>
                                      <span className="text-xs sm:text-sm font-bold text-primary">
                                        {getIssueTotals(e, "sample").cartons +
                                          getIssueTotals(e, "inspection")
                                            .cartons +
                                          getIssueTotals(e, "ship")
                                            .cartons}{" "}
                                        /{" "}
                                        {(
                                          getIssueTotals(e, "sample").pcs +
                                          getIssueTotals(e, "inspection").pcs +
                                          getIssueTotals(e, "ship").pcs
                                        ).toLocaleString()}
                                      </span>
                                    </div>
                                  </div>
                                </div>
                                <DropdownMenuSeparator />
                                {/* View / Delete update history are intentionally hidden from the action menu */}

                                {canEdit && (
                                  <DropdownMenuItem
                                    className="gap-2"
                                    onSelect={() => handleEdit(e, true)}
                                  >
                                    <Pencil className="h-4 w-4 text-emerald-500" />
                                    Edit Entry
                                  </DropdownMenuItem>
                                )}
                                {canDelete && (
                                  <DropdownMenuItem
                                    className="gap-2"
                                    onSelect={() => deleteEntry(e.id)}
                                  >
                                    <Trash2 className="h-4 w-4 text-rose-500" />
                                    Delete Entry
                                  </DropdownMenuItem>
                                )}
                                <DropdownMenuSeparator />
                                {canPrint && (
                                  <DropdownMenuItem
                                    className="gap-2"
                                    onSelect={() => printEntry(e)}
                                  >
                                    <Printer className="h-4 w-4 text-muted-foreground" />
                                    Print Entry
                                  </DropdownMenuItem>
                                )}
                              </DropdownMenuContent>
                            </DropdownMenu>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </div>
      </main>

      {modalOpen && buyer && (
        <CartonEntryModal
          key={editing?.id || `new-${modalEntryType}`}
          open={modalOpen}
          onOpenChange={(v) => {
            setModalOpen(v);
            if (!v) setEditing(null);
          }}
          buyerId={buyer.id}
          entryType={modalEntryType}
          editing={editing}
          showHeaderFields={!editing || headerFieldsEditable}
          onSaved={() => {
            setModalOpen(false);
            setEditing(null);
            load();
          }}
          onViewHistory={
            ["sample", "inspection", "ship"].includes(modalEntryType) &&
            issueHistoryParent
              ? viewIssueHistory
              : undefined
          }
          historyCount={
            ["sample", "inspection", "ship"].includes(modalEntryType)
              ? issueHistoryList.length
              : 0
          }
        />
      )}

      {issueHistoryOpen && buyer && (
        <SampleHistoryModal
          open={issueHistoryOpen}
          onOpenChange={setIssueHistoryOpen}
          type={issueHistoryType}
          buyerName={buyer.name}
          entries={issueHistoryList as any}
          onNew={startNewIssue}
          onEdit={editIssueFromHistory}
          onChanged={load}
          readOnly={!!isViewOnlyRole}
        />
      )}

      <Dialog open={locationDialogOpen} onOpenChange={setLocationDialogOpen}>
        <DialogContent className="max-w-2xl">
          <DialogHeader>
            <DialogTitle>
              {locationMode === "stock"
                ? "Stock Location Breakdown"
                : "Receive Location Breakdown"}
            </DialogTitle>
            <DialogDescription>
              {locationMode === "stock"
                ? "This view shows the remaining stock balance by location for the selected row."
                : "This view shows the received carton and piece totals by location for the selected row."}
            </DialogDescription>
          </DialogHeader>
          {locationEntry ? (
            (() => {
              const fullDateTime = (value?: string | null) => {
                if (!value) return "—";
                const d = new Date(value);
                return Number.isNaN(d.getTime()) ? "—" : d.toLocaleString();
              };
              const baseBreakdown = locationEntry.carton_rows.reduce(
                (acc, row) => {
                  const location = row.location || "Unspecified";
                  const pcs = (row.cartons || 0) * (row.pcs_per_ctn || 0);
                  const rowDate = row.created_at
                    ? new Date(row.created_at)
                    : null;
                  const rowUpdated = row.updated_at
                    ? new Date(row.updated_at)
                    : rowDate;
                  if (!acc[location])
                    acc[location] = {
                      cartons: 0,
                      pcs: 0,
                      racks: new Set<string>(),
                      latest: null as Date | null,
                      updated: null as Date | null,
                    };
                  acc[location].cartons += row.cartons || 0;
                  acc[location].pcs += pcs;
                  if (row.rack?.trim()) acc[location].racks.add(row.rack);
                  if (
                    rowDate &&
                    (!acc[location].latest || rowDate > acc[location].latest!)
                  )
                    acc[location].latest = rowDate;
                  if (
                    rowUpdated &&
                    (!acc[location].updated ||
                      rowUpdated > acc[location].updated!)
                  )
                    acc[location].updated = rowUpdated;
                  return acc;
                },
                {} as Record<
                  string,
                  {
                    cartons: number;
                    pcs: number;
                    racks: Set<string>;
                    latest: Date | null;
                    updated: Date | null;
                  }
                >,
              );

              const fmtDate = (d: Date | null) =>
                d
                  ? d.toISOString().slice(0, 10)
                  : locationEntry?.entry_date || "—";
              const recvBreakdown = locationEntry.carton_rows.map(
                (row, index) => {
                  const addedAt = row.created_at || null;
                  const updatedAt = row.updated_at || row.created_at || null;
                  const addedDate = addedAt ? new Date(addedAt) : null;
                  return {
                    location: row.location || "Unspecified",
                    cartons: row.cartons || 0,
                    pcs: (row.cartons || 0) * (row.pcs_per_ctn || 0),
                    racks: row.rack?.trim() || "—",
                    date: fmtDate(
                      addedDate && !Number.isNaN(addedDate.getTime())
                        ? addedDate
                        : null,
                    ),
                    hover: `Added: ${fullDateTime(addedAt)}\nLast updated: ${fullDateTime(updatedAt)}`,
                    key: row.id || `${row.location || "row"}-${index}`,
                  };
                },
              );

              const breakdown =
                locationMode === "stock"
                  ? (() => {
                      const remaining: Record<string, any> = {};
                      Object.keys(baseBreakdown).forEach((loc) => {
                        remaining[loc] = {
                          ...baseBreakdown[loc],
                          racks: new Set(baseBreakdown[loc].racks),
                        };
                      });

                      // Deduct issued quantities dynamically: first from the
                      // exact pick location, then from any other location that
                      // still has stock. Balances never go below zero, so when
                      // total stock hits zero every location reads zero.
                      const orderedLocs = () =>
                        Object.keys(remaining).sort((a, b) => {
                          const da =
                            remaining[a].latest?.getTime?.() ?? 0;
                          const db =
                            remaining[b].latest?.getTime?.() ?? 0;
                          return da - db;
                        });

                      const deduct = (
                        preferred: string,
                        cartons: number,
                        pcs: number,
                      ) => {
                        let ctnLeft = cartons;
                        let pcsLeft = pcs;
                        const order = [
                          ...(remaining[preferred] ? [preferred] : []),
                          ...orderedLocs().filter((l) => l !== preferred),
                        ];
                        order.forEach((loc) => {
                          const bucket = remaining[loc];
                          if (!bucket) return;
                          if (ctnLeft > 0 && bucket.cartons > 0) {
                            const take = Math.min(bucket.cartons, ctnLeft);
                            bucket.cartons -= take;
                            ctnLeft -= take;
                          }
                          if (pcsLeft > 0 && bucket.pcs > 0) {
                            const take = Math.min(bucket.pcs, pcsLeft);
                            bucket.pcs -= take;
                            pcsLeft -= take;
                          }
                        });
                      };

                      issueEntries.forEach((ie) => {
                        if (isReturned(ie.remarks)) return;
                        if ((ie.po_no || "") !== (locationEntry.po_no || ""))
                          return;
                        if ((ie.style || "") !== (locationEntry.style || ""))
                          return;
                        ie.carton_rows.forEach((row) => {
                          const location = row.location || "Unspecified";
                          const cartons = row.cartons || 0;
                          const pcs = cartons * (row.pcs_per_ctn || 0);
                          deduct(location, cartons, pcs);
                        });
                      });

                      return Object.keys(remaining)
                        .sort((a, b) => a.localeCompare(b))
                        .map((location) => ({
                          location,
                          cartons: remaining[location]?.cartons || 0,
                          pcs: remaining[location]?.pcs || 0,
                          racks:
                            Array.from(remaining[location]?.racks || []).join(
                              ", ",
                            ) || "—",
                          date: fmtDate(remaining[location]?.latest || null),
                          hover: `Added: ${fullDateTime(remaining[location]?.latest?.toISOString())}\nLast updated: ${fullDateTime(remaining[location]?.updated?.toISOString())}`,
                          key: location,
                        }));
                    })()
                  : recvBreakdown;


              const inRange = (d?: string) => {
                if (!locationFrom && !locationTo) return true;
                const val = (d || "").slice(0, 10);
                if (!val) return false;
                if (locationFrom && val < locationFrom) return false;
                if (locationTo && val > locationTo) return false;
                return true;
              };
              const visible = breakdown.filter((item: any) =>
                inRange(item.date),
              );
              const totalCtn = visible.reduce(
                (sum, item) => sum + item.cartons,
                0,
              );
              const totalPcs = visible.reduce((sum, item) => sum + item.pcs, 0);

              return (
                <div className="space-y-4">
                  <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
                    <div className="flex items-center gap-2">
                      <input
                        type="date"
                        value={locationFrom}
                        onChange={(e) => setLocationFrom(e.target.value)}
                        className="rounded-xl border border-border bg-muted px-2 py-2 text-xs sm:text-sm text-foreground focus:border-primary focus:outline-none"
                      />
                      <span className="text-xs text-muted-foreground">to</span>
                      <input
                        type="date"
                        value={locationTo}
                        onChange={(e) => setLocationTo(e.target.value)}
                        className="rounded-xl border border-border bg-muted px-2 py-2 text-xs sm:text-sm text-foreground focus:border-primary focus:outline-none"
                      />
                      {(locationFrom || locationTo) && (
                        <button
                          type="button"
                          onClick={() => {
                            setLocationFrom("");
                            setLocationTo("");
                          }}
                          aria-label="Clear location date filter"
                          className="inline-flex items-center justify-center w-7 h-7 rounded-full bg-background text-muted-foreground hover:text-destructive"
                        >
                          <X className="w-3.5 h-3.5" />
                        </button>
                      )}
                    </div>
                    <Button
                      variant="outline"
                      size="sm"
                      className="border-primary text-primary hover:bg-primary/10"
                      onClick={() =>
                        printNode(
                          locationPrintRef.current,
                          locationMode === "stock"
                            ? "Stock Location Breakdown"
                            : "Receive Location Breakdown",
                          `SI No: ${locationEntry.si_no || "—"} · Challan: ${locationEntry.challan || "—"} · PO No: ${locationEntry.po_no || "—"} · Style: ${locationEntry.style || "—"}`,
                        )
                      }
                    >
                      <Printer className="w-4 h-4 mr-1" /> Print
                    </Button>
                  </div>
                  <div className="overflow-x-auto" ref={locationPrintRef}>
                    <table className="w-full text-xs sm:text-sm border border-border border-separate border-spacing-0">
                      <thead>
                        <tr className="bg-muted text-left text-[9px] sm:text-xs text-muted-foreground">
                          <th className="py-2 sm:py-3 px-2 sm:px-4 border border-border/60">
                            Date
                          </th>
                          <th className="py-2 sm:py-3 px-2 sm:px-4 border border-border/60">
                            Location / Rack
                          </th>
                          <th className="py-2 sm:py-3 px-2 sm:px-4 border border-border/60 text-right">
                            {locationMode === "stock" ? "Stock" : "Recv"} CTN
                          </th>
                        </tr>
                      </thead>
                      <tbody>
                        {visible.map((item) => (
                          <tr
                            key={(item as any).key || item.location}
                            className="hover:bg-muted/50"
                          >
                            <td
                              title={(item as any).hover}
                              className="py-2 sm:py-3 px-2 sm:px-4 border border-border/60 text-[9px] sm:text-xs whitespace-nowrap cursor-help"
                            >
                              {(item as any).date ||
                                locationEntry?.entry_date ||
                                "—"}
                            </td>
                            <td className="py-2 sm:py-3 px-2 sm:px-4 border border-border/60">
                              {item.location}
                              {item.racks && item.racks !== "—"
                                ? ` (${item.racks})`
                                : ""}
                            </td>
                            <td
                              className={`py-2 sm:py-3 px-2 sm:px-4 text-right border border-border/60 font-semibold ${
                                item.cartons < 0 || item.pcs < 0
                                  ? "text-destructive"
                                  : ""
                              }`}
                            >
                              <div>{item.cartons.toLocaleString()} CTN</div>
                              <div
                                className={`text-[9px] sm:text-xs font-normal ${
                                  item.pcs < 0
                                    ? "text-destructive"
                                    : "text-muted-foreground"
                                }`}
                              >
                                {item.pcs.toLocaleString()} pcs
                              </div>
                            </td>

                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                  <div className="flex items-center justify-between border-t-2 border-primary pt-3 sm:pt-4 text-xs sm:text-sm text-foreground">
                    <div className="text-muted-foreground">Total</div>
                    <div className="font-bold text-primary text-right">
                      <div>{totalCtn} CTN</div>
                      <div className="text-[9px] sm:text-xs font-normal text-muted-foreground">
                        {totalPcs.toLocaleString()} pcs
                      </div>
                    </div>
                  </div>
                </div>
              );
            })()
          ) : (
            <div className="py-6 text-center text-muted-foreground">
              No location details available.
            </div>
          )}
        </DialogContent>
      </Dialog>

      <Dialog
        open={metricDetailOpen}
        onOpenChange={(open) => {
          setMetricDetailOpen(open);
          if (!open) {
            setMetricDetailKey(null);
            setMetricDetailSearch("");
          }
        }}
      >
        <DialogContent className="max-w-3xl max-h-[90vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle>
              {metricDetailKey
                ? `${metricDetailKey.charAt(0).toUpperCase()}${metricDetailKey.slice(1)} Details`
                : "Details"}
            </DialogTitle>
            <DialogDescription>
              Search the matching entries and print this detail view.
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-3">
            <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
              <div className="relative flex-1">
                <Search className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground" />
                <input
                  value={metricDetailSearch}
                  onChange={(e) => setMetricDetailSearch(e.target.value)}
                  placeholder="Search details"
                  className="w-full rounded-xl border border-border bg-muted pl-9 pr-9 py-2 text-sm text-foreground focus:border-primary focus:outline-none focus:ring-2 focus:ring-primary/20"
                />
                {metricDetailSearch && (
                  <button
                    type="button"
                    onClick={() => setMetricDetailSearch("")}
                    aria-label="Clear detail search"
                    className="absolute right-2 top-1/2 -translate-y-1/2 inline-flex items-center justify-center w-6 h-6 rounded-full bg-background hover:bg-destructive/10 text-muted-foreground hover:text-destructive transition-colors"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>
              <Button
                variant="outline"
                size="sm"
                className="border-primary text-primary hover:bg-primary/10"
                onClick={() => printNode(metricPrintRef.current, "Details")}
              >
                <Printer className="w-4 h-4 mr-1" /> Print
              </Button>
            </div>
            <div
              className="max-h-[55vh] overflow-auto rounded-lg border border-border/60"
              ref={metricPrintRef}
            >
              {visibleMetricDetailEntries.length === 0 ? (
                <div className="p-4 text-sm text-muted-foreground">
                  No entries found.
                </div>
              ) : (
                <table className="w-full text-[11px] sm:text-sm">
                  <thead className="bg-muted/60 text-left text-[9px] sm:text-xs tracking-wide text-muted-foreground">
                    <tr>
                      <th className="px-2 sm:px-3 py-2 border-b border-border/60">
                        Date
                      </th>
                      <th className="px-2 sm:px-3 py-2 border-b border-border/60">
                        SI
                      </th>
                      <th className="px-2 sm:px-3 py-2 border-b border-border/60">
                        PO
                      </th>
                      <th className="px-2 sm:px-3 py-2 border-b border-border/60">
                        Style
                      </th>
                      <th className="px-2 sm:px-3 py-2 border-b border-border/60 text-right">
                        CTN
                      </th>
                      <th className="px-2 sm:px-3 py-2 border-b border-border/60 text-right">
                        PCS
                      </th>
                    </tr>
                  </thead>
                  <tbody>
                    {visibleMetricDetailEntries.map((entry) => (
                      <tr
                        key={entry.id}
                        onClick={() => jumpToTableRow(entry.id)}
                        title="Go to this row in the table"
                        className="cursor-pointer border-b border-border/60 last:border-b-0 hover:bg-muted/40"
                      >
                        <td className="px-2 sm:px-3 py-2 whitespace-nowrap">
                          {entry.entry_date}
                        </td>
                        <td className="px-2 sm:px-3 py-2">
                          {entry.si_no || "—"}
                        </td>
                        <td className="px-2 sm:px-3 py-2">
                          {entry.po_no || "—"}
                        </td>
                        <td className="px-2 sm:px-3 py-2">
                          {entry.style || "—"}
                        </td>
                        <td className="px-2 sm:px-3 py-2 text-right font-semibold">
                          {entry.cartons.toLocaleString()}
                        </td>
                        <td className="px-2 sm:px-3 py-2 text-right">
                          {entry.pcs.toLocaleString()}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                  <tfoot>
                    <tr className="bg-primary/10 font-bold text-primary">
                      <td className="px-2 sm:px-3 py-2" colSpan={4}>
                        Total
                      </td>
                      <td className="px-2 sm:px-3 py-2 text-right">
                        {metricDetailTotals.cartons.toLocaleString()}
                      </td>
                      <td className="px-2 sm:px-3 py-2 text-right">
                        {metricDetailTotals.pcs.toLocaleString()}
                      </td>
                    </tr>
                  </tfoot>
                </table>
              )}
            </div>
          </div>
          <DialogFooter>
            <Button
              variant="secondary"
              onClick={() => setMetricDetailOpen(false)}
            >
              Close
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={historyDialogOpen} onOpenChange={setHistoryDialogOpen}>
        <DialogContent className="max-w-3xl max-h-[90vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <Eye className="w-5 h-5 text-sky-500" />
              Update History
            </DialogTitle>
            <DialogDescription>
              View a list of all updates and changes made to this entry.
            </DialogDescription>
          </DialogHeader>
          <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
            <div className="relative flex-1">
              <Search className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground" />
              <input
                value={historySearch}
                onChange={(e) => setHistorySearch(e.target.value)}
                placeholder="Search action / user"
                className="w-full rounded-xl border border-border bg-muted pl-9 pr-9 py-2 text-xs sm:text-sm text-foreground focus:border-primary focus:outline-none focus:ring-2 focus:ring-primary/20"
              />
              {historySearch && (
                <button
                  type="button"
                  onClick={() => setHistorySearch("")}
                  aria-label="Clear history search"
                  className="absolute right-2 top-1/2 -translate-y-1/2 inline-flex items-center justify-center w-6 h-6 rounded-full bg-background text-muted-foreground hover:text-destructive"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              )}
            </div>
            <div className="flex items-center gap-2">
              <input
                type="date"
                value={historyFrom}
                onChange={(e) => setHistoryFrom(e.target.value)}
                className="rounded-xl border border-border bg-muted px-2 py-2 text-xs sm:text-sm text-foreground focus:border-primary focus:outline-none"
              />
              <span className="text-xs text-muted-foreground">to</span>
              <input
                type="date"
                value={historyTo}
                onChange={(e) => setHistoryTo(e.target.value)}
                className="rounded-xl border border-border bg-muted px-2 py-2 text-xs sm:text-sm text-foreground focus:border-primary focus:outline-none"
              />
              {(historyFrom || historyTo) && (
                <button
                  type="button"
                  onClick={() => {
                    setHistoryFrom("");
                    setHistoryTo("");
                  }}
                  aria-label="Clear history date filter"
                  className="inline-flex items-center justify-center w-7 h-7 rounded-full bg-background text-muted-foreground hover:text-destructive"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              )}
            </div>
          </div>
          <div className="overflow-x-auto" ref={historyPrintRef}>
            <table className="w-full text-sm border border-border border-separate border-spacing-0">
              <thead>
                <tr className="bg-gradient-to-r from-muted to-muted/50 text-left text-xs text-muted-foreground">
                  <th className="py-3 px-4 border border-border/60">
                    Date & Time
                  </th>
                  <th className="py-3 px-4 border border-border/60">Action</th>
                  <th className="py-3 px-4 border border-border/60">User</th>
                  <th className="py-3 px-4 border border-border/60 text-center">
                    Details
                  </th>
                </tr>
              </thead>
              <tbody>
                {filteredHistoryEvents.length === 0 ? (
                  <tr>
                    <td
                      colSpan={4}
                      className="py-6 text-center text-muted-foreground"
                    >
                      No update history found.
                    </td>
                  </tr>
                ) : (
                  filteredHistoryEvents.map((event) => {
                    const canDeleteThis =
                      canDeleteHistory &&
                      (event.user_id === user?.id || isAdmin(user));
                    return (
                      <tr
                        key={event.id}
                        className="transition-all duration-300 border-l-4 border-l-transparent hover:border-l-sky-500 hover:bg-sky-500/5 hover:shadow-md"
                      >
                        <td className="py-3 px-4 border border-border/60 text-xs font-mono">
                          {new Date(event.created_at).toLocaleString()}
                        </td>
                        <td className="py-3 px-4 border border-border/60 font-semibold">
                          <span className="inline-block px-2 py-1 rounded-md bg-muted text-xs transition-colors duration-200">
                            {event.action}
                          </span>
                        </td>
                        <td className="py-3 px-4 border border-border/60 text-sm text-muted-foreground">
                          {userName(event.user_id)}
                        </td>
                        <td className="py-3 px-4 border border-border/60 text-center">
                          <div className="inline-flex items-center gap-2">
                            <button
                              type="button"
                              className="inline-flex items-center justify-center gap-2 rounded-lg border border-sky-500/50 bg-sky-500/10 px-3 py-2 text-xs font-medium text-sky-600 transition-all duration-200 hover:bg-sky-500/20 hover:border-sky-500 hover:scale-110 hover:shadow-md"
                              onClick={() => openHistoryDetail(event)}
                            >
                              <Eye className="w-4 h-4" />
                              View
                            </button>
                            {canDeleteThis && (
                              <button
                                type="button"
                                aria-label="Delete history entry"
                                className="inline-flex items-center justify-center rounded-lg border border-rose-500/50 bg-rose-500/10 p-2 text-rose-600 transition-all duration-200 hover:bg-rose-500/20 hover:border-rose-500"
                                onClick={() =>
                                  deleteSingleHistory(event.id, event.user_id)
                                }
                              >
                                <Trash2 className="w-4 h-4" />
                              </button>
                            )}
                          </div>
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
          <DialogFooter>
            <Button
              variant="outline"
              size="sm"
              className="border-primary text-primary hover:bg-primary/10"
              onClick={() =>
                printNode(historyPrintRef.current, "Update History")
              }
            >
              <Printer className="w-4 h-4 mr-1" /> Print
            </Button>
            <Button
              variant="secondary"
              onClick={() => setHistoryDialogOpen(false)}
            >
              Close
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={historyDetailOpen} onOpenChange={setHistoryDetailOpen}>
        <DialogContent className="w-full max-w-full sm:max-w-3xl max-h-[90vh] overflow-y-auto px-4 sm:px-6">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <ShieldCheck className="w-5 h-5 text-amber-500" />
              Update Details
            </DialogTitle>
            <DialogDescription>
              Review the detailed changes made in this update.
            </DialogDescription>
            <div className="flex items-center gap-2 mt-3 sm:hidden">
              <span className="inline-flex items-center gap-1 rounded-full bg-amber-500/15 px-3 py-1 text-[11px] font-semibold text-amber-900 dark:bg-amber-500/20 dark:text-amber-100">
                <span className="h-2 w-2 rounded-full bg-amber-500" />
                Changes
              </span>
              <span className="inline-flex items-center gap-1 rounded-full bg-slate-900/10 px-3 py-1 text-[11px] font-medium text-slate-900 dark:bg-slate-200/15 dark:text-slate-100">
                {(() => {
                  const meta = selectedHistoryEvent?.meta || {};
                  const beforeRaw = meta.before || meta.old || meta.previous || {};
                  const afterRaw = meta.after || meta.new || meta.current || {};
                  const beforeRows = Array.isArray(beforeRaw?.rows) ? beforeRaw.rows : [];
                  const afterRows = Array.isArray(afterRaw?.rows) ? afterRaw.rows : [];
                  const rowDiffs = getRowDiffs(beforeRows, afterRows);
                  const added = rowDiffs.added.length;
                  const updated = rowDiffs.updated.length;
                  const removed = rowDiffs.removed.length;
                  const labels = [];
                  if (added) labels.push(`${added} added`);
                  if (updated) labels.push(`${updated} updated`);
                  if (removed) labels.push(`${removed} removed`);
                  return labels.length > 0 ? labels.join(" · ") : formatHistoryActionLabel(selectedHistoryEvent?.action || "");
                })()}
              </span>
            </div>
          </DialogHeader>
          {selectedHistoryEvent ? (
            <div className="space-y-6" ref={detailPrintRef}>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 sm:gap-3">
                <div className="rounded-2xl border border-border/60 border-l-4 border-l-primary bg-muted/40 px-4 py-3 flex items-center justify-between sm:flex-col sm:items-start sm:gap-2 shadow-sm">
                  <span className="text-[10px] sm:text-[11px] uppercase tracking-wider font-semibold text-muted-foreground">
                    Action
                  </span>
                  <span className="inline-block px-3 py-1 rounded-full bg-primary text-primary-foreground text-[11px] font-semibold">
                    {formatHistoryActionLabel(selectedHistoryEvent.action)}
                  </span>
                </div>
                <div className="rounded-2xl border border-border/60 border-l-4 border-l-sky-500 bg-muted/40 px-4 py-3 flex items-center justify-between sm:flex-col sm:items-start sm:gap-2 shadow-sm">
                  <span className="text-[10px] sm:text-[11px] uppercase tracking-wider font-semibold text-muted-foreground">
                    Date &amp; Time
                  </span>
                  <span className="text-[11px] sm:text-xs font-mono font-semibold text-foreground text-right sm:text-left">
                    {new Date(selectedHistoryEvent.created_at).toLocaleString()}
                  </span>
                </div>
                <div className="rounded-2xl border border-border/60 border-l-4 border-l-emerald-500 bg-muted/40 px-4 py-3 flex items-center justify-between sm:flex-col sm:items-start sm:gap-2 shadow-sm">
                  <span className="text-[10px] sm:text-[11px] uppercase tracking-wider font-semibold text-muted-foreground">
                    User
                  </span>
                  <span className="text-[11px] sm:text-xs font-semibold text-foreground text-right sm:text-left">
                    {userName(selectedHistoryEvent.user_id)}
                  </span>
                </div>
              </div>

              <div className="space-y-2">
                <h4 className="text-xs sm:text-sm font-semibold text-foreground">
                  Changes Made:
                </h4>
                <div className="overflow-x-hidden sm:overflow-x-auto">
                  <table className="w-full text-sm border border-border border-separate border-spacing-0 sm:table sm:min-w-[600px]">
                    <thead className="hidden sm:table-header-group">
                      <tr className="sm:table-row bg-gradient-to-r from-amber-500/20 to-amber-500/10 text-left text-xs text-foreground dark:text-foreground">
                        <th className="py-3 px-4 border border-border/60 text-foreground dark:text-foreground">
                          Field
                        </th>
                        <th className="py-3 px-4 border border-border/60 text-foreground dark:text-foreground">
                          Previous Value
                        </th>
                        <th className="py-3 px-4 border border-border/60 text-foreground dark:text-foreground">
                          Updated Value
                        </th>
                      </tr>
                    </thead>
                    <tbody>
                      {(() => {
                        const meta = selectedHistoryEvent.meta || {};
                        const beforeRaw =
                          meta.before || meta.old || meta.previous || {};
                        const afterRaw =
                          meta.after || meta.new || meta.current || {};
                        const beforeRows = Array.isArray(beforeRaw?.rows)
                          ? beforeRaw.rows
                          : [];
                        const afterRows = Array.isArray(afterRaw?.rows)
                          ? afterRaw.rows
                          : [];
                        const rowDiffs = getRowDiffs(beforeRows, afterRows);
                        const beforeTotals = getRowTotals(beforeRows);
                        const afterTotals = getRowTotals(afterRows);
                        const actionLabel = selectedHistoryEvent.action;
                        const hasRowChanges =
                          rowDiffs.added.length > 0 ||
                          rowDiffs.updated.length > 0 ||
                          rowDiffs.removed.length > 0;

                        if (hasRowChanges) {
                          return (
                            <>
                              {rowDiffs.added.length > 0 && (
                                <>
                                  {rowDiffs.added.map((row, index) => (
                                    <tr
                                      key={`added-${index}`}
                                      className="block sm:table-row border border-border/60 rounded-3xl sm:rounded-none mb-3 sm:mb-0 overflow-hidden border-l-4 border-l-emerald-500 bg-emerald-50/80 dark:bg-emerald-500/10 shadow-sm"
                                    >
                                      <td className="block sm:table-cell py-3 px-4 border border-border/60 w-full sm:w-auto text-foreground dark:text-foreground">
                                        <span className="text-[11px] tracking-normal text-muted-foreground dark:text-muted-foreground sm:hidden">
                                          Field
                                        </span>
                                        <div className="font-semibold text-foreground dark:text-foreground">New carton row</div>
                                        <div className="text-muted-foreground dark:text-muted-foreground">Added row</div>
                                      </td>
                                      <td className="block sm:table-cell py-3 px-4 border border-border/60 w-full sm:w-auto text-foreground dark:text-foreground">
                                        <span className="text-[11px] tracking-normal text-muted-foreground dark:text-muted-foreground sm:hidden">
                                          Previous value
                                        </span>
                                        <div className="font-semibold text-foreground dark:text-foreground">Previous total</div>
                                        <div className="text-muted-foreground dark:text-muted-foreground">{beforeTotals.cartons} CTN / {beforeTotals.pcs} PCS</div>
                                      </td>
                                      <td className="block sm:table-cell py-3 px-4 border border-border/60 w-full sm:w-auto text-foreground dark:text-foreground">
                                        <span className="text-[11px] tracking-normal text-muted-foreground dark:text-muted-foreground sm:hidden">
                                          Updated value
                                        </span>
                                        {renderCartonRowFields(row, undefined, true)}
                                      </td>
                                    </tr>
                                  ))}
                                </>
                              )}

                              {rowDiffs.updated.length > 0 && (
                                <>
                                  {rowDiffs.updated.map((diff, index) => (
                                    <tr
                                      key={`updated-${index}`}
                                      className="block sm:table-row border border-border/60 rounded-3xl sm:rounded-none mb-3 sm:mb-0 overflow-hidden border-l-4 border-l-amber-500 bg-amber-50/80 dark:bg-amber-500/10 shadow-sm"
                                    >
                                      <td className="block sm:table-cell py-3 px-4 border border-border/60 w-full sm:w-auto text-foreground dark:text-foreground">
                                        <span className="text-[11px] tracking-normal text-muted-foreground dark:text-muted-foreground sm:hidden">
                                          Field
                                        </span>
                                        <div className="font-semibold text-foreground dark:text-foreground">Updated carton row</div>
                                        <div className="text-muted-foreground dark:text-muted-foreground">Edited row values</div>
                                      </td>
                                      <td className="block sm:table-cell py-3 px-4 border border-border/60 w-full sm:w-auto text-foreground dark:text-foreground">
                                        <span className="text-[11px] tracking-normal text-muted-foreground dark:text-muted-foreground sm:hidden">
                                          Previous value
                                        </span>
                                        {renderCartonRowFields(diff.before, diff.after)}
                                      </td>
                                      <td className="block sm:table-cell py-3 px-4 border border-border/60 w-full sm:w-auto text-foreground dark:text-foreground">
                                        <span className="text-[11px] tracking-normal text-muted-foreground dark:text-muted-foreground sm:hidden">
                                          Updated value
                                        </span>
                                        {renderCartonRowFields(diff.after, diff.before)}
                                      </td>
                                    </tr>
                                  ))}
                                </>
                              )}

                              {rowDiffs.removed.length > 0 && (
                                <>
                                  {rowDiffs.removed.length > 0 && (
                                    <>
                                      {rowDiffs.removed.map((row, index) => (
                                        <tr
                                          key={`removed-${index}`}
                                          className="block sm:table-row border border-border/60 rounded-3xl sm:rounded-none mb-3 sm:mb-0 overflow-hidden border-l-4 border-l-red-500 bg-red-50/80 dark:bg-red-500/10 shadow-sm"
                                        >
                                          <td className="block sm:table-cell py-3 px-4 border border-border/60 w-full sm:w-auto text-foreground dark:text-foreground">
                                            <span className="text-[11px] tracking-normal text-muted-foreground dark:text-muted-foreground sm:hidden">
                                              Field
                                            </span>
                                            <div className="font-semibold text-foreground dark:text-foreground">Removed carton row</div>
                                            <div className="text-muted-foreground dark:text-muted-foreground">Row removed from the entry</div>
                                          </td>
                                          <td className="block sm:table-cell py-3 px-4 border border-border/60 w-full sm:w-auto text-foreground dark:text-foreground">
                                            <span className="text-[11px] tracking-normal text-muted-foreground dark:text-muted-foreground sm:hidden">
                                              Previous value
                                            </span>
                                            {renderCartonRowFields(row)}
                                          </td>
                                          <td className="block sm:table-cell py-3 px-4 border border-border/60 w-full sm:w-auto text-foreground dark:text-foreground">
                                            <span className="text-[11px] tracking-normal text-muted-foreground dark:text-muted-foreground sm:hidden">
                                              Updated value
                                            </span>
                                            <div className="font-semibold text-foreground dark:text-foreground">Removed row</div>
                                            <div className="text-muted-foreground dark:text-muted-foreground">No updated value</div>
                                          </td>
                                        </tr>
                                      ))}
                                    </>
                                  )}
                                </>
                              )}

                              <tr className="block sm:table-row border border-border/60 rounded-3xl sm:rounded-none mb-3 sm:mb-0 overflow-hidden bg-slate-50 dark:bg-slate-900/80 shadow-sm">
                                <td className="block sm:table-cell py-3 px-4 border border-border/60 w-full sm:w-auto text-foreground dark:text-foreground">
                                  <span className="text-[11px] tracking-normal text-muted-foreground dark:text-muted-foreground sm:hidden">
                                    Field
                                  </span>
                                  <div className="font-semibold text-foreground">Total</div>
                                </td>
                                <td className="block sm:table-cell py-3 px-4 border border-border/60 w-full sm:w-auto text-foreground dark:text-foreground">
                                  <span className="text-[11px] tracking-normal text-muted-foreground dark:text-muted-foreground sm:hidden">
                                    Previous value
                                  </span>
                                  {beforeTotals.cartons} CTN / {beforeTotals.pcs} PCS
                                </td>
                                <td className="block sm:table-cell py-3 px-4 border border-border/60 w-full sm:w-auto text-foreground dark:text-foreground">
                                  <span className="text-[11px] tracking-normal text-muted-foreground dark:text-muted-foreground sm:hidden">
                                    Updated value
                                  </span>
                                  {afterTotals.cartons} CTN / {afterTotals.pcs} PCS
                                </td>
                              </tr>
                            </>
                          );
                        }

                        const flatten = (raw: any) => {
                          const out: Record<string, any> = {};
                          const entry = raw?.entry || {};
                          const rows = Array.isArray(raw?.rows) ? raw.rows : [];
                          const trackedEntry = [
                            "si_no",
                            "entry_date",
                            "challan",
                            "po_no",
                            "style",
                            "entry_type",
                          ];
                          trackedEntry.forEach((k) => {
                            if (k in entry) out[k] = entry[k];
                          });
                          const totalCtn = rows.reduce(
                            (s: number, r: any) => s + (Number(r.cartons) || 0),
                            0,
                          );
                          const totalPcs = rows.reduce(
                            (s: number, r: any) =>
                              s +
                              (Number(r.cartons) || 0) *
                                (Number(r.pcs_per_ctn) || 0),
                            0,
                          );
                          out["total_ctn"] = totalCtn;
                          out["total_pcs"] = totalPcs;
                          out["locations"] =
                            rows
                              .map(
                                (r: any) =>
                                  `${r.location || "—"} (${r.cartons || 0} CTN × ${r.pcs_per_ctn || 0})`,
                              )
                              .join(", ") || "—";
                          return out;
                        };
                        const before = flatten(beforeRaw);
                        const after = flatten(afterRaw);
                        const keys = Array.from(
                          new Set([
                            ...Object.keys(before),
                            ...Object.keys(after),
                          ]),
                        );
                        if (keys.length === 0) {
                          return (
                            <tr>
                              <td
                                colSpan={3}
                                className="py-6 text-center text-muted-foreground"
                              >
                                No changes recorded.
                              </td>
                            </tr>
                          );
                        }
                        return keys.map((key) => {
                          const b = before[key],
                            a = after[key];
                          const changed =
                            JSON.stringify(b) !== JSON.stringify(a);
                          const label = historyFieldLabels[key] || key;
                          return (
                            <tr
                              key={key}
                              className={`transition-all duration-300 border-l-4 ${changed ? "border-l-amber-500 bg-amber-500/5" : "border-l-transparent"}`}
                            >
                              <td className="py-3 px-4 border border-border/60 font-semibold text-foreground">
                                {label}
                              </td>
                              <td
                                className={`py-3 px-4 border border-border/60 ${changed ? "bg-red-500/10 text-muted-foreground" : "text-muted-foreground"}`}
                              >
                                <span className="font-mono text-xs">
                                  {b === undefined || b === null || b === ""
                                    ? "—"
                                    : String(b)}
                                </span>
                              </td>
                              <td
                                className={`py-3 px-4 border border-border/60 ${changed ? "bg-emerald-500/10 text-foreground font-semibold" : "text-foreground"}`}
                              >
                                <span className="font-mono text-xs">
                                  {a === undefined || a === null || a === ""
                                    ? "—"
                                    : String(a)}
                                </span>
                              </td>
                            </tr>
                          );
                        });
                      })()}
                    </tbody>
                  </table>
                </div>
              </div>
            </div>
          ) : (
            <div className="py-6 text-center text-muted-foreground">
              No details available.
            </div>
          )}
          <DialogFooter>
            <Button
              variant="outline"
              size="sm"
              className="border-primary text-primary hover:bg-primary/10"
              onClick={() =>
                printNode(detailPrintRef.current, "Update Details")
              }
            >
              <Printer className="w-4 h-4 mr-1" /> Print
            </Button>
            <Button
              variant="secondary"
              onClick={() => setHistoryDetailOpen(false)}
            >
              Close
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {confirmDeleteDialog}
    </div>
  );
}

function MetricCard({
  label,
  value,
  tint,
  onClick,
}: {
  label: string;
  value: Stats;
  tint: string;
  onClick?: () => void;
}) {
  const cardClassName =
    "metric-card border border-border p-4 rounded-lg bg-gradient-to-br from-muted/50 to-muted/20 text-left w-full";
  const content = (
    <>
      <div className="flex items-center justify-between text-xs tracking-wider text-muted-foreground font-semibold">
        {label}
      </div>
      <div
        className={`text-2xl font-bold mt-3 transition-colors duration-300 ${tint}`}
      >
        {value.cartons.toLocaleString()} <span className="text-sm">CTN</span>
      </div>
      <div className="text-xs text-muted-foreground mt-1 transition-colors duration-300">
        {value.pcs.toLocaleString()} <span className="font-semibold">pcs</span>
      </div>
    </>
  );

  if (onClick) {
    return (
      <button
        type="button"
        onClick={onClick}
        className={`${cardClassName} cursor-pointer`}
      >
        {content}
      </button>
    );
  }

  return <div className={cardClassName}>{content}</div>;
}
