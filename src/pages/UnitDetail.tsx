import { useEffect, useMemo, useRef, useState } from "react";
import { Link, Navigate, useParams, useSearchParams } from "react-router-dom";
import AppHeader from "@/components/AppHeader";
import {
  useAuth,
  isAdmin,
  isManagement,
  isStoreManager,
  isStoreUser,
  canAccessUnit,
} from "@/contexts/AuthContext";
import { useAppSelector } from "@/store/hooks";
import { adminOperation } from "@/services/AdminService";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogFooter,
} from "@/components/ui/dialog";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Input } from "@/components/ui/input";
import {
  Plus,
  ChevronLeft,
  ChevronRight,
  Trash2,
  Pencil,
  Users,
  Printer,
  FileDown,
  Search,
  ArrowRight,
  X,
  RefreshCw,
  AlertTriangle,
} from "lucide-react";
import { toast } from "sonner";
import { ConfirmDeleteDialog } from "@/components/ConfirmDeleteDialog";
import * as XLSX from "xlsx";

interface Unit {
  id: string;
  name: string;
  location: string | null;
}
interface Buyer {
  id: string;
  name: string;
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
  inspection: Stats;
}
const emptyStat: Stats = { cartons: 0, pcs: 0 };
const makeEmpty = (): Totals => ({
  recv: { ...emptyStat },
  stock: { ...emptyStat },
  ship: { ...emptyStat },
  sample: { ...emptyStat },
  inspection: { ...emptyStat },
});

// Cycling color palettes for buyer cards — every card carries a distinctive border color.
const BUYER_CARD_PALETTES = [
  {
    border: "border-sky-500/60",
    hover: "hover:border-sky-400",
    text: "text-sky-400",
  },
  {
    border: "border-emerald-500/60",
    hover: "hover:border-emerald-400",
    text: "text-emerald-400",
  },
  {
    border: "border-orange-500/60",
    hover: "hover:border-orange-400",
    text: "text-orange-400",
  },
  {
    border: "border-violet-500/60",
    hover: "hover:border-violet-400",
    text: "text-violet-400",
  },
  {
    border: "border-pink-500/60",
    hover: "hover:border-pink-400",
    text: "text-pink-400",
  },
  {
    border: "border-amber-500/60",
    hover: "hover:border-amber-400",
    text: "text-amber-400",
  },
  {
    border: "border-cyan-500/60",
    hover: "hover:border-cyan-400",
    text: "text-cyan-400",
  },
  {
    border: "border-fuchsia-500/60",
    hover: "hover:border-fuchsia-400",
    text: "text-fuchsia-400",
  },
];

const parseEntryMeta = (r: string | null): Record<string, string> => {
  if (!r) return {};
  try {
    return JSON.parse(r);
  } catch {
    return {};
  }
};

const getBuyerLastActivity = (
  buyer: { id: string; updated_at?: string | null; created_at?: string | null },
  entriesById: Record<string, any>,
) => {
  const buyerTime = new Date(
    (buyer as any).updated_at || (buyer as any).created_at || 0,
  ).getTime();
  const entryTimes = Object.values(entriesById)
    .filter((entry: any) => entry.buyer_id === buyer.id && !entry.is_deleted)
    .map((entry: any) =>
      new Date(
        entry.updated_at || entry.created_at || entry.entry_date || 0,
      ).getTime(),
    );

  return entryTimes.length ? Math.max(buyerTime, ...entryTimes) : buyerTime;
};

const getEffectiveIssue = (entry: {
  remarks: string | null;
  carton_rows: { cartons: number; pcs_per_ctn: number }[];
}): Stats => {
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

type MetricKey = "recv" | "stock" | "ship" | "sample" | "inspection";

export default function UnitDetail() {
  const { unitId } = useParams();
  const { user } = useAuth();
  const [showAdd, setShowAdd] = useState(false);
  const [newBuyer, setNewBuyer] = useState("");
  const [searchParams, setSearchParams] = useSearchParams();
  const [search, setSearch] = useState("");
  const [detail, setDetail] = useState<{
    key: MetricKey;
    label: string;
  } | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<string | null>(null);
  const buyerHighlight = searchParams.get("buyerHighlight");
  const highlightRowRef = useRef<HTMLAnchorElement | null>(null);
  const [highlightedId, setHighlightedId] = useState<string | null>(
    buyerHighlight,
  );

  const unitsById = useAppSelector((s) => s.units.byId);
  const buyersById = useAppSelector((s) => s.buyers.byId);
  const entriesById = useAppSelector((s) => s.carton_entries.byId);
  const rowsById = useAppSelector((s) => s.carton_rows.byId);

  useEffect(() => {
    if (!highlightedId || !highlightRowRef.current) return;
    const timer = setTimeout(() => {
      highlightRowRef.current?.scrollIntoView({
        behavior: "smooth",
        block: "center",
      });
      const next = new URLSearchParams(searchParams);
      next.delete("buyerHighlight");
      setSearchParams(next, { replace: true });
    }, 150);
    const fadeTimer = setTimeout(() => setHighlightedId(null), 3000);
    return () => {
      clearTimeout(timer);
      clearTimeout(fadeTimer);
    };
  }, [highlightedId, searchParams, setSearchParams]);

  const { unit, buyers, buyerTotals, unitTotals } = useMemo(() => {
    const unit = (unitId ? unitsById[unitId] : null) as Unit | null;
    let buyers = (Object.values(buyersById) as any[])
      .filter((b) => b.unit_id === unitId && !b.is_deleted)
      .sort((a, b) => {
        const ta = getBuyerLastActivity(a, entriesById);
        const tb = getBuyerLastActivity(b, entriesById);
        if (tb !== ta) return tb - ta;
        return (a.name || "").localeCompare(b.name || "");
      }) as Buyer[];
    if (user && isStoreUser(user)) {
      const allowed = new Set(user.buyer_ids || []);
      buyers = buyers.filter((b) => allowed.has(b.id));
    }

    const rowsByEntry: Record<string, any[]> = {};
    for (const r of Object.values(rowsById) as any[]) {
      (rowsByEntry[r.entry_id] ||= []).push(r);
    }

    const buyerTotals: Record<string, Totals> = {};
    const unitTotals = makeEmpty();
    for (const b of buyers) {
      const t = makeEmpty();
      const entries = (Object.values(entriesById) as any[]).filter(
        (e) => e.buyer_id === b.id && !e.is_deleted,
      );
      for (const e of entries) {
        const rows = rowsByEntry[e.id] || [];
        const cartons = rows.reduce((s, r) => s + (r.cartons || 0), 0);
        const pcs = rows.reduce(
          (s, r) => s + (r.cartons || 0) * (r.pcs_per_ctn || 0),
          0,
        );
        const eff = getEffectiveIssue({
          remarks: e.remarks,
          carton_rows: rows,
        });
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
            t.inspection.cartons += eff.cartons;
            t.inspection.pcs += eff.pcs;
            t.stock.cartons -= eff.cartons;
            t.stock.pcs -= eff.pcs;
            break;
        }
      }
      buyerTotals[b.id] = t;
      (Object.keys(unitTotals) as (keyof Totals)[]).forEach((k) => {
        unitTotals[k].cartons += t[k].cartons;
        unitTotals[k].pcs += t[k].pcs;
      });
    }
    return { unit, buyers, buyerTotals, unitTotals };
  }, [unitId, user?.id, unitsById, buyersById, entriesById, rowsById]);

  if (user && !canAccessUnit(user, unitId)) return <Navigate to="/" replace />;

  const isUnitScope =
    isAdmin(user) ||
    isManagement(user) ||
    (isStoreManager(user) && user?.unit_id === unitId);
  const canAdd =
    isUnitScope && (isAdmin(user) || !!(user as any)?.perm_add_buyer);
  const canEdit = isUnitScope && (isAdmin(user) || !!user?.perm_edit);
  const canDelete = isUnitScope && (isAdmin(user) || !!user?.perm_delete);
  const canExcel = isAdmin(user) || !!user?.perm_excel;
  const canPrint = isAdmin(user) || !!user?.perm_print;

  const filteredBuyers = buyers.filter(
    (b) =>
      !search.trim() ||
      b.name.toLowerCase().includes(search.trim().toLowerCase()),
  );

  const addBuyer = async () => {
    const name = newBuyer.trim();
    if (!name || !unitId || !user) return;
    const duplicate = buyers.some(
      (b) => b.name.trim().toLowerCase() === name.toLowerCase(),
    );
    if (duplicate) {
      toast.error("Buyer name already exists. Please use a different name.");
      return;
    }
    try {
      await adminOperation({
        action: "insert",
        table: "buyers",
        data: { name, unit_id: unitId },
        userId: user.id,
      });
      setNewBuyer("");
      setShowAdd(false);
      toast.success("Buyer added");
    } catch (e: any) {
      toast.error(e.message);
    }
  };

  const deleteBuyer = (id: string) => {
    setDeleteTarget(id);
  };

  const confirmDeleteBuyer = async () => {
    if (!user || !deleteTarget) return;
    try {
      await adminOperation({
        action: "soft-delete",
        table: "buyers",
        data: { id: deleteTarget },
        userId: user.id,
      });
      toast.success("Buyer removed");
    } catch (e: any) {
      toast.error(e.message);
    }
    setDeleteTarget(null);
  };

  const editBuyer = async (id: string, currentName: string) => {
    if (!user) return;
    const name = prompt("Edit buyer name", currentName);
    if (name === null) return;
    const trimmed = name.trim();
    if (!trimmed) return toast.error("Name is required");
    const duplicate = buyers.some(
      (b) => b.id !== id && b.name.trim().toLowerCase() === trimmed.toLowerCase(),
    );
    if (duplicate) {
      return toast.error("Buyer name already exists. Please choose a different name.");
    }
    try {
      await adminOperation({
        action: "update",
        table: "buyers",
        data: { id, updates: { name: trimmed } },
        userId: user.id,
      });
      toast.success("Buyer updated");
    } catch (e: any) {
      toast.error(e.message);
    }
  };

  const printBuyers = () => {
    const esc = (v: unknown) =>
      String(v ?? "").replace(
        /[&<>]/g,
        (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;" })[c] as string,
      );
    const num = (n: number) => (Number(n) || 0).toLocaleString();
    const cell = (t: { cartons: number; pcs: number }) =>
      `<td class="r"><span class="v">${num(t.cartons)}</span> <span class="p">(${num(t.pcs)})</span></td>`;
    const order = ["recv", "ship", "inspection", "sample", "stock"] as const;
    const rows = filteredBuyers
      .map((b) => {
        const t = buyerTotals[b.id] || makeEmpty();
        return `<tr><td class="b">${esc(b.name)}</td>${order.map((k) => cell(t[k])).join("")}</tr>`;
      })
      .join("");
    const tt = filteredBuyers.reduce(
      (acc, b) => {
        const t = buyerTotals[b.id] || makeEmpty();
        order.forEach((k) => {
          acc[k].cartons += t[k].cartons;
          acc[k].pcs += t[k].pcs;
        });
        return acc;
      },
      {
        recv: { cartons: 0, pcs: 0 },
        ship: { cartons: 0, pcs: 0 },
        inspection: { cartons: 0, pcs: 0 },
        sample: { cartons: 0, pcs: 0 },
        stock: { cartons: 0, pcs: 0 },
      } as Record<(typeof order)[number], { cartons: number; pcs: number }>,
    );

    const html = `<!DOCTYPE html><html lang="en"><head><meta charset="utf-8"><title>${esc(unit?.name || "Buyers")}</title>
<style>
  @page { size: A4; margin: 0; }
  * { box-sizing: border-box; }
 body { font-family: Arial, Helvetica, sans-serif; color: #111827; font-size: 11px; margin: 0; }
  .page { padding: 14mm; }
 h1 { font-size: 15px; text-align: center; margin: 0; }
  .sub { text-align: center; font-size: 11px; color: #374151; margin-top: 3px; }
  .rule { border-bottom: 2px solid #111827; margin: 10px 0 10px; }
  .printed { font-size: 10px; color: #2563eb; margin-bottom: 10px; }
 table { width: 100%; border-collapse: collapse; }
 th, td { border: 1px solid #d1d5db; padding: 5px 7px; text-align: left; }
 th { background: #f3f4f6; font-size: 10px; color: #1d4ed8; }
  .r { text-align: right; }
  .b { color: #2563eb; font-weight: bold; }
  .v { color: #1d4ed8; }
  .p { color: #dc2626; }
 tr.total td { font-weight: bold; background: #f9fafb; }
</style></head><body><div class="page">
  <h1>${esc(unit?.name || "Unit")}</h1>
  <div class="sub">Buyers Summary</div>
  <div class="rule"></div>
  <div class="printed">Printed ${esc(new Date().toLocaleString("en-GB"))}</div>
  <table>
    <thead><tr><th>Buyer</th><th class="r">Recv CTN (Pcs)</th><th class="r">Ship CTN (Pcs)</th><th class="r">Inspection CTN (Pcs)</th><th class="r">Sample CTN (Pcs)</th><th class="r">Stock CTN (Pcs)</th></tr></thead>
    <tbody>${rows || '<tr><td colspan="6" style="text-align:center;color:#6b7280;font-style:italic">No buyers</td></tr>'}
      <tr class="total"><td>Total</td>${order.map((k) => cell(tt[k])).join("")}</tr>
    </tbody>
  </table>
</div></body></html>`;
    const w = window.open("", "_blank", "width=900,height=1000");
    if (!w) return;
    w.document.write(html);
    w.document.close();
    w.focus();
    setTimeout(() => w.print(), 350);
  };

  const exportExcel = () => {
    const rows = buyers.map((b) => {
      const t = buyerTotals[b.id] || makeEmpty();
      return {
        Buyer: b.name,
        "Recv CTN": t.recv.cartons,
        "Recv PCS": t.recv.pcs,
        "Ship CTN": t.ship.cartons,
        "Ship PCS": t.ship.pcs,
        "Stock CTN": t.stock.cartons,
        "Stock PCS": t.stock.pcs,
        "Sample CTN": t.sample.cartons,
        "Sample PCS": t.sample.pcs,
        "Inspection CTN": t.inspection.cartons,
        "Inspection PCS": t.inspection.pcs,
      };
    });
    const ws = XLSX.utils.json_to_sheet(rows);
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, "Buyers");
    XLSX.writeFile(wb, `${unit?.name || "unit"}-buyers.xlsx`);
  };

  const openDetail = (key: MetricKey, label: string) =>
    setDetail({ key, label });

  return (
    <div className="min-h-screen bg-background">
      <AppHeader
        title={unit?.name || "Unit"}
        subtitle={unit?.location || undefined}
      />
      <main className="w-full p-4 space-y-5">
        <div className="flex items-center justify-between gap-3 flex-wrap">
          <div className="flex items-center gap-3 flex-wrap">
            {!isStoreUser(user) && (
              <Link
                to="/"
                className="inline-flex items-center justify-center w-9 h-9 rounded-full bg-card border border-border text-foreground hover:border-primary/60 hover:text-primary transition-colors shadow-sm"
                aria-label="Back"
                title="Back"
              >
                <ChevronLeft className="w-4 h-4" />
              </Link>
            )}
            <h2 className="text-xl font-semibold text-muted-foreground">
              Buyers Overview
            </h2>
            <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full border border-primary/40 bg-primary/10 text-primary text-sm font-semibold">
              <Users className="w-3.5 h-3.5" /> Buyers · {buyers.length}
            </span>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {canPrint && (
              <Button
                variant="outline"
                size="sm"
                onClick={() => printBuyers()}
                className="rounded-xl hover:bg-transparent"
              >
                <Printer className="w-4 h-4 mr-1.5" /> Print
              </Button>
            )}
            {canExcel && (
              <Button
                variant="outline"
                size="sm"
                onClick={exportExcel}
                className="rounded-xl hover:bg-transparent"
              >
                <FileDown className="w-4 h-4 mr-1.5" /> Excel
              </Button>
            )}
            {canAdd && (
              <Button
                variant="outline"
                size="sm"
                onClick={() => setShowAdd(true)}
                className="rounded-xl border-primary text-primary hover:bg-primary/10"
              >
                <Plus className="w-4 h-4 mr-1.5" /> Add Buyer
              </Button>
            )}
          </div>
        </div>

        {/* Big totals tiles */}
        <section className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-5 gap-3">
          <BigTile
            label="Total Recv CTN"
            value={unitTotals.recv}
            tint="text-sky-400"
            border="border-sky-500/40"
            onDetails={() => openDetail("recv", "Total RECV")}
          />
          <BigTile
            label="Total Stock CTN"
            value={unitTotals.stock}
            tint="text-emerald-400"
            border="border-emerald-500/40"
            onDetails={() => openDetail("stock", "Total STOCK")}
          />
          <BigTile
            label="Total Shipment CTN"
            value={unitTotals.ship}
            tint="text-orange-400"
            border="border-orange-500/40"
            onDetails={() => openDetail("ship", "Total SHIPMENT")}
          />
          <BigTile
            label="Total Sample CTN"
            value={unitTotals.sample}
            tint="text-violet-400"
            border="border-violet-500/40"
            onDetails={() => openDetail("sample", "Total SAMPLE")}
          />
          <BigTile
            label="Total Inspection CTN"
            value={unitTotals.inspection}
            tint="text-pink-400"
            border="border-pink-500/40"
            onDetails={() => openDetail("inspection", "Total INSPECTION")}
          />
        </section>

        {/* Search */}
        <div className="card-surface p-2">
          <div className="relative">
            <Search className="w-4 h-4 absolute left-4 top-1/2 -translate-y-1/2 text-muted-foreground" />
            <input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search buyer"
              className="w-full rounded-xl bg-transparent border-0 pl-11 pr-10 py-3 text-sm text-foreground focus:outline-none focus:ring-2 focus:ring-primary/30"
            />
            {search.trim() && (
              <button
                type="button"
                onClick={() => setSearch("")}
                aria-label="Clear filter"
                className="absolute right-3 top-1/2 -translate-y-1/2 inline-flex items-center justify-center w-6 h-6 rounded-full bg-muted hover:bg-destructive/10 text-muted-foreground hover:text-destructive transition-colors"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            )}
          </div>
        </div>

        {/* Buyer list */}
        <section id="buyers-list">
          {filteredBuyers.length === 0 ? (
            <div className="card-surface p-10 text-center text-muted-foreground">
              {buyers.length === 0
                ? "No buyers yet"
                : "No buyers match your search"}
            </div>
          ) : (
            <div className="grid gap-4 grid-cols-1 md:grid-cols-2">
              {filteredBuyers.map((b, idx) => {
                const t = buyerTotals[b.id] || makeEmpty();
                const palette =
                  BUYER_CARD_PALETTES[idx % BUYER_CARD_PALETTES.length];
                const lastActivity = getBuyerLastActivity(
                  b as any,
                  entriesById,
                );
                const lastActivityLabel = lastActivity
                  ? new Intl.DateTimeFormat("en", {
                      weekday: "short",
                      day: "numeric",
                      month: "short",
                      year: "numeric",
                      hour: "numeric",
                      minute: "2-digit",
                    }).format(new Date(lastActivity))
                  : null;
                return (
                  <Link
                    key={b.id}
                    ref={
                      highlightedId === b.id ? highlightRowRef : undefined
                    }
                    to={`/buyer/${b.id}`}
                    className={`card-surface p-4 block border-2 ${palette.border} ${palette.hover} transition-all hover:-translate-y-0.5 hover:shadow-lg group relative ${
                      highlightedId === b.id
                        ? "ring-2 ring-inset ring-primary/60 animate-pulse"
                        : ""
                    }`}
                  >
                    <div className="flex items-start justify-between mb-4">
                      <div className="flex-1">
                        <h3 className="font-display font-bold text-lg group-hover:text-primary transition-colors flex items-center gap-1 tracking-tight">
                          {b.name}{" "}
                          <ChevronRight className="w-4 h-4 opacity-60" />
                        </h3>
                      </div>
                      <div className="flex items-center gap-2">
                        {lastActivityLabel && (
                          <span
                            className="relative inline-flex items-center gap-1.5 text-muted-foreground hover:text-primary transition-colors group/upd"
                            onClick={(e) => e.preventDefault()}
                            aria-label={`Last updated ${lastActivityLabel}`}
                          >
                            <RefreshCw className="w-4 h-4 shrink-0" />
                            <span className="hidden lg:inline-flex items-center whitespace-nowrap text-[11px] font-medium border border-border/70 bg-muted/40 rounded-md px-2 py-0.5">
                              {lastActivityLabel}
                            </span>
                            <span className="pointer-events-none absolute right-0 top-full mt-1 z-20 hidden group-hover/upd:block lg:hidden whitespace-nowrap rounded-md border border-border bg-popover px-2 py-1 text-[11px] font-medium text-popover-foreground shadow-md">
                              Last updated · {lastActivityLabel}
                            </span>
                          </span>
                        )}
                        {(canEdit || canDelete) && (
                          <div
                            className="flex items-center gap-2"
                            onClick={(e) => e.preventDefault()}
                          >
                            {canEdit && (
                              <button
                                onClick={(e) => {
                                  e.preventDefault();
                                  editBuyer(b.id, b.name);
                                }}
                                className="text-muted-foreground hover:text-primary"
                              >
                                <Pencil className="w-4 h-4" />
                              </button>
                            )}
                            {canDelete && (
                              <button
                                onClick={(e) => {
                                  e.preventDefault();
                                  deleteBuyer(b.id);
                                }}
                                className="text-muted-foreground hover:text-destructive"
                              >
                                <Trash2 className="w-4 h-4" />
                              </button>
                            )}
                          </div>
                        )}
                      </div>
                    </div>

                    <div className="grid grid-cols-2 gap-3">
                      <TotalTile
                        label="Recv"
                        value={t.recv}
                        tint="text-sky-400"
                      />
                      <TotalTile
                        label="Stock"
                        value={t.stock}
                        tint="text-emerald-400"
                      />
                      <TotalTile
                        label="Ship"
                        value={t.ship}
                        tint="text-orange-400"
                      />
                      <TotalTile
                        label="Sample"
                        value={t.sample}
                        tint="text-violet-400"
                      />
                      <div className="col-span-2">
                        <TotalTile
                          label="Inspection"
                          value={t.inspection}
                          tint="text-pink-400"
                        />
                      </div>
                    </div>
                  </Link>
                );
              })}
            </div>
          )}
        </section>
      </main>

      <Dialog open={showAdd} onOpenChange={setShowAdd}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Add Buyer</DialogTitle>
          </DialogHeader>
          <Input
            value={newBuyer}
            onChange={(e) => setNewBuyer(e.target.value)}
            placeholder="Buyer name (e.g. M&S)"
          />
          <DialogFooter>
            <Button variant="ghost" onClick={() => setShowAdd(false)}>
              Cancel
            </Button>
            <Button
              onClick={addBuyer}
              className="bg-primary hover:bg-primary/90"
            >
              Add
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={!!detail} onOpenChange={(o) => !o && setDetail(null)}>
        <DialogContent className="max-w-2xl w-[95vw] sm:w-full max-h-[90vh] overflow-y-auto p-4 sm:p-6">
          <DialogHeader>
            <DialogTitle className="text-base sm:text-lg pr-8">
              {detail?.label} Details
            </DialogTitle>
          </DialogHeader>
          {detail && (
            <BuyerBreakdown
              detail={detail}
              buyers={buyers}
              buyerTotals={buyerTotals}
              canPrint={canPrint}
              unitName={unit?.name || "Unit"}
            />
          )}
        </DialogContent>
      </Dialog>

      <ConfirmDeleteDialog
        open={!!deleteTarget}
        options={{
          title: "Remove this buyer?",
          description:
            "This buyer and its carton entries will be moved to the recycle bin.",
          target: buyers.find((b) => b.id === deleteTarget)?.name,
          confirmLabel: "Move to bin",
          note: "Recoverable from Recycle Bin in the admin panel.",
        }}
        onCancel={() => setDeleteTarget(null)}
        onConfirm={confirmDeleteBuyer}
      />
    </div>
  );
}

function BuyerBreakdown({
  detail,
  buyers,
  buyerTotals,
  canPrint,
  unitName,
}: {
  detail: { key: MetricKey; label: string };
  buyers: Buyer[];
  buyerTotals: Record<string, Totals>;
  canPrint: boolean;
  unitName: string;
}) {
  const [q, setQ] = useState("");
  const rows = buyers
    .map((b) => ({
      buyer: b,
      value: buyerTotals[b.id]?.[detail.key] || { cartons: 0, pcs: 0 },
    }))
    .filter(
      (r) =>
        !q.trim() ||
        r.buyer.name.toLowerCase().includes(q.trim().toLowerCase()),
    );
  const total = rows.reduce(
    (a, r) => ({
      cartons: a.cartons + r.value.cartons,
      pcs: a.pcs + r.value.pcs,
    }),
    { cartons: 0, pcs: 0 },
  );

  const printDetail = () => {
    const esc = (v: unknown) =>
      String(v ?? "").replace(
        /[&<>]/g,
        (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;" })[c] as string,
      );
    const num = (n: number) => (Number(n) || 0).toLocaleString();
    const body = rows
      .map(
        (r) =>
          `<tr><td class="b">${esc(r.buyer.name)}</td><td class="r"><span class="v">${num(r.value.cartons)}</span> <span class="p">(${num(r.value.pcs)})</span></td></tr>`,
      )
      .join("");
    const html = `<!DOCTYPE html><html lang="en"><head><meta charset="utf-8"><title>${esc(detail.label)}</title>
<style>
  @page { size: A4; margin: 0; }
 body { font-family: Arial, Helvetica, sans-serif; color: #111827; font-size: 11px; margin: 0; }
  .page { padding: 14mm; }
 h1 { font-size: 15px; text-align: center; margin: 0; color: #1d4ed8; }
  .sub { text-align: center; font-size: 11px; color: #2563eb; margin-top: 3px; }
  .rule { border-bottom: 2px solid #111827; margin: 10px 0; }
 table { width: 100%; border-collapse: collapse; }
 th, td { border: 1px solid #d1d5db; padding: 5px 7px; text-align: left; }
 th { font-size: 10px; color: #1d4ed8; }
  .r { text-align: right; } .b { color: #2563eb; font-weight: bold; }
  .v { color: #1d4ed8; font-weight: bold; } .p { color: #dc2626; }
 tr.total td { font-weight: bold; }
</style></head><body><div class="page">
  <h1>${esc(unitName)}</h1>
  <div class="sub">${esc(detail.label)} — Buyer Breakdown${q.trim() ? ` (filter: ${esc(q.trim())})` : ""}</div>
  <div class="rule"></div>
  <table><thead><tr><th>Buyer</th><th class="r">CTN (Pcs)</th></tr></thead>
  <tbody>${body || '<tr><td colspan="2" style="text-align:center;color:#6b7280">No buyers</td></tr>'}
  <tr class="total"><td>Total</td><td class="r">${num(total.cartons)} (${num(total.pcs)})</td></tr>
  </tbody></table>
</div></body></html>`;
    const w = window.open("", "_blank", "width=900,height=1000");
    if (!w) return;
    w.document.write(html);
    w.document.close();
    w.focus();
    setTimeout(() => w.print(), 350);
  };

  return (
    <div className="space-y-3">
      <div className="flex flex-col sm:flex-row gap-2 sm:items-center">
        <div className="relative flex-1">
          <Search className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground" />
          <Input
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder="Search buyer..."
            className="pl-9 pr-9 h-9 rounded-xl text-sm"
          />
          {q && (
            <button
              onClick={() => setQ("")}
              className="absolute right-2.5 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground"
            >
              <X className="w-4 h-4" />
            </button>
          )}
        </div>
        {canPrint && (
          <Button
            variant="outline"
            size="sm"
            onClick={printDetail}
            className="rounded-xl hover:bg-transparent shrink-0"
          >
            <Printer className="w-4 h-4 mr-1.5" /> Print
          </Button>
        )}
      </div>

      <div className="border border-border/60 rounded-xl overflow-hidden">
        <div className="flex items-center gap-2 px-3 sm:px-4 py-2.5 text-[10px] sm:text-xs font-semibold tracking-wider text-muted-foreground bg-muted/50 border-b border-border/60">
          <div className="flex-1 min-w-0">Buyer</div>
          <div className="w-28 sm:w-40 text-right">CTN / PCS</div>
        </div>
        <div className="divide-y divide-border/60">
          {rows.length === 0 ? (
            <div className="px-4 py-6 text-center text-sm text-muted-foreground">
              No buyers found
            </div>
          ) : (
            rows.map((r) => (
              <Link
                key={r.buyer.id}
                to={`/buyer/${r.buyer.id}`}
                className="flex items-center gap-2 px-3 sm:px-4 py-2.5 text-sm hover:bg-muted/40"
              >
                <div className="flex-1 min-w-0 font-semibold truncate">
                  {r.buyer.name}
                </div>
                <div className="w-28 sm:w-40 text-right leading-tight">
                  <span className="font-bold text-primary">
                    {r.value.cartons.toLocaleString()}
                  </span>
                  <span className="text-muted-foreground"> / </span>
                  <span className="text-xs font-medium text-muted-foreground">
                    {r.value.pcs.toLocaleString()} pcs
                  </span>
                </div>
              </Link>
            ))
          )}
        </div>
        <div className="flex items-center gap-2 px-3 sm:px-4 py-3 text-sm font-bold bg-primary/10 border-t border-border/60">
          <div className="flex-1">Total</div>
          <div className="w-28 sm:w-40 text-right leading-tight">
            <span className="text-primary">
              {total.cartons.toLocaleString()}
            </span>
            <span className="text-muted-foreground"> / </span>
            <span className="text-xs">{total.pcs.toLocaleString()} pcs</span>
          </div>
        </div>
      </div>
    </div>
  );
}

function BigTile({
  label,
  value,
  tint,
  border,
  onDetails,
}: {
  label: string;
  value: Stats;
  tint: string;
  border: string;
  onDetails: () => void;
}) {
  return (
    <button
      onClick={onDetails}
      className={`text-left rounded-2xl bg-card p-5 border ${border} shadow-[0_4px_20px_rgba(0,0,0,0.25)] flex flex-col gap-2 hover:brightness-110 transition-all`}
    >
      <div className="text-xs tracking-wider text-muted-foreground font-semibold">
        {label}
      </div>
      <div className={`text-4xl font-extrabold ${tint} leading-none`}>
        {value.cartons.toLocaleString()}
      </div>
      <div className="text-sm text-muted-foreground">
        <span className="text-foreground font-semibold">
          {value.pcs.toLocaleString()}
        </span>{" "}
        pcs
      </div>
      <span className="mt-1 inline-flex items-center gap-1 text-sm font-semibold text-primary transition-colors self-start">
        Details <ArrowRight className="w-3.5 h-3.5" />
      </span>
    </button>
  );
}

function TotalTile({
  label,
  value,
  tint,
}: {
  label: string;
  value: Stats;
  tint: string;
}) {
  return (
    <div className="metric-card border border-border p-4 text-center">
      <div className="text-xs tracking-wider opacity-80">{label}</div>
      <div className={`text-2xl font-bold mt-1 ${tint}`}>
        {value.cartons.toLocaleString()} CTN
      </div>
      <div className="text-xs opacity-80">{value.pcs.toLocaleString()} pcs</div>
    </div>
  );
}
