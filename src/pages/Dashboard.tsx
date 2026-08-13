import { useMemo, useState } from "react";
import { Link, Navigate } from "react-router-dom";
import AppHeader from "@/components/AppHeader";
import {
  useAuth,
  isManagement,
  isStoreManager,
  isStoreUser,
  isAdmin,
} from "@/contexts/AuthContext";
import { useAppSelector } from "@/store/hooks";
import {
  ArrowDownToLine,
  Boxes,
  Ship,
  FlaskConical,
  MapPin,
  ChevronRight,
  Printer,
  FileSpreadsheet,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { buildWorkbook, downloadBlob } from "@/lib/excel";
import logo from "@/assets/mnr-logo.jpg";

interface Unit {
  id: string;
  name: string;
  location: string | null;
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

const emptyTotals = (): Totals => ({
  recv: { cartons: 0, pcs: 0 },
  stock: { cartons: 0, pcs: 0 },
  ship: { cartons: 0, pcs: 0 },
  sample: { cartons: 0, pcs: 0 },
  inspection: { cartons: 0, pcs: 0 },
});

const parseEntryMeta = (r: string | null): Record<string, string> => {
  if (!r) return {};
  try {
    return JSON.parse(r);
  } catch {
    return {};
  }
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

type DetailKey = "recv" | "stock" | "ship" | "sample" | "inspection";

export default function Dashboard() {
  const { user } = useAuth();
  const [detail, setDetail] = useState<{
    key: DetailKey;
    label: string;
  } | null>(null);
  const unitsById = useAppSelector((s) => s.units.byId);
  const buyersById = useAppSelector((s) => s.buyers.byId);
  const entriesById = useAppSelector((s) => s.carton_entries.byId);
  const rowsById = useAppSelector((s) => s.carton_rows.byId);

  // Store users: default landing page is their unit's Buyers Overview.
  if (user && isStoreUser(user) && user.unit_id) {
    return <Navigate to={`/unit/${user.unit_id}`} replace />;
  }

  const { units, unitTotals, globalTotals } = useMemo(() => {
    // Visible units
    let units = Object.values(unitsById) as Unit[];
    units = units.filter((u: any) => !u.is_deleted);
    if (user && isStoreManager(user) && user.unit_id) {
      units = units.filter((u) => u.id === user.unit_id);
    }
    units.sort((a, b) => a.name.localeCompare(b.name));

    // Group rows by entry
    const rowsByEntry: Record<string, any[]> = {};
    for (const r of Object.values(rowsById) as any[]) {
      (rowsByEntry[r.entry_id] ||= []).push(r);
    }

    // Buyers grouped by unit
    const buyers = Object.values(buyersById) as any[];
    const buyersByUnit: Record<string, any[]> = {};
    for (const b of buyers) {
      if (b.is_deleted) continue;
      (buyersByUnit[b.unit_id] ||= []).push(b);
    }

    const totalsForBuyer = (buyerId: string): Totals => {
      const t = emptyTotals();
      const entries = (Object.values(entriesById) as any[]).filter(
        (e) => e.buyer_id === buyerId && !e.is_deleted,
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
      return t;
    };

    const unitTotals: Record<string, Totals> = {};
    for (const u of units) {
      const t = emptyTotals();
      for (const b of buyersByUnit[u.id] || []) {
        const bt = totalsForBuyer(b.id);
        (Object.keys(t) as (keyof Totals)[]).forEach((k) => {
          t[k].cartons += bt[k].cartons;
          t[k].pcs += bt[k].pcs;
        });
      }
      unitTotals[u.id] = t;
    }

    const globalTotals = emptyTotals();
    Object.values(unitTotals).forEach((t) => {
      (Object.keys(globalTotals) as (keyof Totals)[]).forEach((k) => {
        globalTotals[k].cartons += t[k].cartons;
        globalTotals[k].pcs += t[k].pcs;
      });
    });

    return { units, unitTotals, globalTotals };
  }, [unitsById, buyersById, entriesById, rowsById, user?.id]);

  const dashboardTitle = isStoreManager(user)
    ? "Store Management Dashboard"
    : "Management Dashboard";
  const dashboardSubtitle = isStoreManager(user)
    ? "MNR Group Store Operations"
    : "MNR Group Finished Goods Warehouse";
  const canPrint = isAdmin(user) || !!user?.perm_print;
  const canExcel = isAdmin(user) || !!(user as any)?.perm_excel;

  const exportExcel = async () => {
    const rows = units.map((u) => {
      const t = unitTotals[u.id] || emptyTotals();
      return {
        name: u.name,
        location: u.location || "",
        type: "Unit",
        recv_ctn: t.recv.cartons,
        recv_pcs: t.recv.pcs,
        ship_ctn: t.ship.cartons,
        ship_pcs: t.ship.pcs,
        insp_ctn: t.inspection.cartons,
        insp_pcs: t.inspection.pcs,
        sample_ctn: t.sample.cartons,
        sample_pcs: t.sample.pcs,
        stock_ctn: t.stock.cartons,
        stock_pcs: t.stock.pcs,
      };
    });
    rows.push({
      name: "TOTAL",
      location: "",
      type: "",
      recv_ctn: globalTotals.recv.cartons,
      recv_pcs: globalTotals.recv.pcs,
      ship_ctn: globalTotals.ship.cartons,
      ship_pcs: globalTotals.ship.pcs,
      insp_ctn: globalTotals.inspection.cartons,
      insp_pcs: globalTotals.inspection.pcs,
      sample_ctn: globalTotals.sample.cartons,
      sample_pcs: globalTotals.sample.pcs,
      stock_ctn: globalTotals.stock.cartons,
      stock_pcs: globalTotals.stock.pcs,
    });
    const blob = await buildWorkbook([
      {
        name: "Units Summary",
        title: "MNR Group Warehouse — Units & Offices Summary",
        columns: [
          { header: "Name", key: "name", width: 26 },
          { header: "Location", key: "location", width: 22 },
          { header: "Type", key: "type", width: 10 },
          { header: "Recv CTN", key: "recv_ctn", width: 12 },
          { header: "Recv Pcs", key: "recv_pcs", width: 12 },
          { header: "Ship CTN", key: "ship_ctn", width: 12 },
          { header: "Ship Pcs", key: "ship_pcs", width: 12 },
          { header: "Inspection CTN", key: "insp_ctn", width: 14 },
          { header: "Inspection Pcs", key: "insp_pcs", width: 14 },
          { header: "Sample CTN", key: "sample_ctn", width: 13 },
          { header: "Sample Pcs", key: "sample_pcs", width: 13 },
          { header: "Stock CTN", key: "stock_ctn", width: 12 },
          { header: "Stock Pcs", key: "stock_pcs", width: 12 },
        ],
        rows,
      },
    ]);
    downloadBlob(
      blob,
      `Units-Offices-Summary-${new Date().toISOString().slice(0, 10)}.xlsx`,
    );
  };

  const printDetail = (d: { key: DetailKey; label: string }) => {
    const esc = (v: unknown) =>
      String(v ?? "").replace(
        /[&<>]/g,
        (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;" })[c] as string,
      );
    const num = (n: number) => (Number(n) || 0).toLocaleString();
    const list = units.map((u) => ({
      u,
      v: unitTotals[u.id]?.[d.key] || { cartons: 0, pcs: 0 },
    }));
    const total = list.reduce(
      (a, r) => ({ cartons: a.cartons + r.v.cartons, pcs: a.pcs + r.v.pcs }),
      { cartons: 0, pcs: 0 },
    );
    const body = list
      .map(
        (r) =>
          `<tr><td class="b">${esc(r.u.name)}</td><td>${esc(r.u.location || "-")}</td><td class="r v">${num(r.v.cartons)}</td><td class="r p">${num(r.v.pcs)}</td></tr>`,
      )
      .join("");
    const html = `<!DOCTYPE html><html lang="en"><head><meta charset="utf-8"><title>${esc(d.label)}</title>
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
  .v { color: #1d4ed8; } .p { color: #dc2626; }
 tr.total td { font-weight: bold; }
</style></head><body><div class="page">
  <h1>MNR Group Warehouse</h1>
  <div class="sub">${esc(d.label)} Details</div>
  <div class="rule"></div>
  <table><thead><tr><th>Location</th><th>Address</th><th class="r">CTN</th><th class="r">Pcs</th></tr></thead>
  <tbody>${body || '<tr><td colspan="4" style="text-align:center;color:#6b7280">No units</td></tr>'}
  <tr class="total"><td>Total</td><td></td><td class="r">${num(total.cartons)}</td><td class="r">${num(total.pcs)}</td></tr>
  </tbody></table>
</div></body></html>`;
    const w = window.open("", "_blank", "width=900,height=1000");
    if (!w) return;
    w.document.write(html);
    w.document.close();
    w.focus();
    setTimeout(() => w.print(), 350);
  };

  const printUnits = () => {
    const esc = (v: unknown) =>
      String(v ?? "").replace(
        /[&<>]/g,
        (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;" })[c] as string,
      );
    const num = (n: number) => (Number(n) || 0).toLocaleString();
    const cell = (t: Stats) =>
      `<td class="r"><span class="v">${num(t.cartons)}</span> <span class="p">(${num(t.pcs)})</span></td>`;
    const order: DetailKey[] = [
      "recv",
      "ship",
      "inspection",
      "sample",
      "stock",
    ];
    const rows = units
      .map((u) => {
        const t = unitTotals[u.id] || emptyTotals();
        return `<tr><td class="b">${esc(u.name)}</td><td class="t">Unit</td>${order.map((k) => cell(t[k])).join("")}</tr>`;
      })
      .join("");
    const html = `<!DOCTYPE html><html lang="en"><head><meta charset="utf-8"><title>Units &amp; Offices Summary</title>
<style>
  @page { size: A4; margin: 0; }
  * { box-sizing: border-box; }
 body { font-family: Arial, Helvetica, sans-serif; color: #111827; font-size: 11px; margin: 0; }
  .page { padding: 14mm; }
 h1 { font-size: 15px; text-align: center; margin: 0; color: #1d4ed8; }
  .sub { text-align: center; font-size: 11px; color: #2563eb; margin-top: 3px; }
  .rule { border-bottom: 2px solid #111827; margin: 10px 0 10px; }
  .printed { font-size: 10px; color: #2563eb; margin-bottom: 10px; }
 table { width: 100%; border-collapse: collapse; }
 th, td { border: 1px solid #d1d5db; padding: 5px 7px; text-align: left; }
 th { background: #fff; font-size: 10px; color: #1d4ed8; font-weight: bold; }
  .r { text-align: right; }
  .b { color: #2563eb; font-weight: bold; }
  .t { color: #2563eb; }
  .v { color: #1d4ed8; }
  .p { color: #dc2626; }
 tr.total td { font-weight: bold; }
</style></head><body><div class="page">
  <h1>MNR Group Warehouse</h1>
  <div class="sub">Units &amp; Offices Summary</div>
  <div class="rule"></div>
  <div class="printed">Printed ${esc(new Date().toLocaleString("en-GB"))}</div>
  <table>
    <thead><tr><th>Name</th><th>Type</th><th class="r">Recv CTN (Pcs)</th><th class="r">Ship CTN (Pcs)</th><th class="r">Inspection CTN (Pcs)</th><th class="r">Sample CTN (Pcs)</th><th class="r">Stock CTN (Pcs)</th></tr></thead>
    <tbody>${rows || '<tr><td colspan="7" style="text-align:center;color:#6b7280;font-style:italic">No units</td></tr>'}
      <tr class="total"><td>Total</td><td></td>${order.map((k) => cell(globalTotals[k])).join("")}</tr>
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

  return (
    <div className="min-h-screen bg-background">
      <AppHeader title={dashboardTitle} subtitle={dashboardSubtitle} />

      <main className="w-full p-4 space-y-6">
        {(canPrint || canExcel) && (
          <div className="flex justify-end gap-2">
            {canPrint && (
              <Button
                variant="outline"
                size="sm"
                onClick={printUnits}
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
                className="rounded-xl hover:bg-transparent border-emerald-500/50 text-emerald-500"
              >
                <FileSpreadsheet className="w-4 h-4 mr-1.5" /> Excel
              </Button>
            )}
          </div>
        )}
        <section className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-5 gap-3">
          <MetricCard
            icon={<ArrowDownToLine />}
            label="Total Recv"
            value={globalTotals.recv}
            tint="text-sky-400"
            border="border-sky-500/40"
            onClick={() => setDetail({ key: "recv", label: "Total RECV" })}
          />
          <MetricCard
            icon={<Boxes />}
            label="Total Stock"
            value={globalTotals.stock}
            tint="text-emerald-400"
            border="border-emerald-500/40"
            onClick={() => setDetail({ key: "stock", label: "Total STOCK" })}
          />
          <MetricCard
            icon={<Ship />}
            label="Total Shipment"
            value={globalTotals.ship}
            tint="text-orange-400"
            border="border-orange-500/40"
            onClick={() => setDetail({ key: "ship", label: "Total SHIPMENT" })}
          />
          <MetricCard
            icon={<FlaskConical />}
            label="Total Sample"
            value={globalTotals.sample}
            tint="text-violet-400"
            border="border-violet-500/40"
            onClick={() => setDetail({ key: "sample", label: "Total SAMPLE" })}
          />
          <MetricCard
            icon={<MapPin />}
            label="Total Inspection"
            value={globalTotals.inspection}
            tint="text-pink-400"
            border="border-pink-500/40"
            onClick={() =>
              setDetail({ key: "inspection", label: "Total INSPECTION" })
            }
          />
        </section>

        <section>
          <h2 className="text-sm tracking-wider text-muted-foreground mb-3">
            Units & Offices
          </h2>
          {units.length === 0 ? (
            <div className="card-surface p-8 text-center text-muted-foreground">
              No units yet.
            </div>
          ) : (
            <div className="grid gap-3 grid-cols-1 sm:grid-cols-2">
              {units.map((u) => {
                const t = unitTotals[u.id] || emptyTotals();
                return (
                  <Link
                    key={u.id}
                    to={`/unit/${u.id}`}
                    className="rounded-2xl bg-card p-4 border-2 border-primary/40 shadow-[0_4px_20px_rgba(0,0,0,0.25)] hover:border-primary transition-colors group"
                  >
                    <div className="flex items-start gap-3 mb-3">
                      <div className="w-11 h-11 shrink-0 rounded-full bg-white ring-2 ring-primary/40 shadow flex items-center justify-center overflow-hidden">
                        <img
                          src={logo}
                          alt="Unit logo"
                          className="w-10 h-10 object-contain"
                        />
                      </div>
                      <div className="flex-1 min-w-0">
                        <h3 className="font-bold text-lg truncate">{u.name}</h3>
                        {u.location && (
                          <p className="text-xs text-muted-foreground flex items-center gap-1 mt-0.5">
                            <MapPin className="w-3 h-3" /> {u.location}
                          </p>
                        )}
                      </div>
                      <ChevronRight className="w-4 h-4 text-muted-foreground group-hover:text-primary transition-colors mt-1" />
                    </div>
                    <div className="space-y-2 text-xs">
                      <div className="grid grid-cols-2 gap-2">
                        <Stat
                          label="Recv"
                          value={t.recv}
                          tint="text-emerald-400"
                        />
                        <Stat
                          label="Stock"
                          value={t.stock}
                          tint="text-sky-400"
                        />
                      </div>
                      <div className="grid grid-cols-2 gap-2">
                        <Stat
                          label="Ship"
                          value={t.ship}
                          tint="text-orange-400"
                        />
                        <Stat
                          label="Sample"
                          value={t.sample}
                          tint="text-violet-400"
                        />
                      </div>
                      <div className="grid grid-cols-1 gap-2">
                        <Stat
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

      <Dialog open={!!detail} onOpenChange={(open) => !open && setDetail(null)}>
        <DialogContent className="max-w-2xl max-h-[90vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle className="flex items-center justify-between gap-3 pr-6">
              <span>{detail?.label} Details</span>
              {canPrint && detail && (
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => printDetail(detail)}
                  className="rounded-xl hover:bg-transparent"
                >
                  <Printer className="w-4 h-4 mr-1.5" /> Print
                </Button>
              )}
            </DialogTitle>
          </DialogHeader>
          {detail && (
            <MetricDetailTable
              detail={detail}
              units={units}
              unitTotals={unitTotals}
            />
          )}
        </DialogContent>
      </Dialog>
    </div>
  );
}

function MetricDetailTable({
  detail,
  units,
  unitTotals,
}: {
  detail: { key: DetailKey; label: string };
  units: Unit[];
  unitTotals: Record<string, Totals>;
}) {
  const rows = units.map((u) => ({
    unit: u,
    value: unitTotals[u.id]?.[detail.key] || { cartons: 0, pcs: 0 },
  }));
  const total = rows.reduce(
    (acc, r) => ({
      cartons: acc.cartons + r.value.cartons,
      pcs: acc.pcs + r.value.pcs,
    }),
    { cartons: 0, pcs: 0 },
  );
  return (
    <div className="space-y-3">
      <div className="border border-border/60 rounded-lg overflow-hidden">
        <div className="grid grid-cols-12 gap-2 px-4 py-2.5 text-xs font-semibold tracking-wider text-muted-foreground bg-muted/50 border-b border-border/60">
          <div className="col-span-5">Location</div>
          <div className="col-span-3 text-right">CTN</div>
          <div className="col-span-4 text-right">PCS</div>
        </div>
        <div className="divide-y divide-border/60">
          {rows.map((r) => (
            <div
              key={r.unit.id}
              className="grid grid-cols-12 gap-2 px-4 py-3 text-sm items-center hover:bg-muted/30"
            >
              <div className="col-span-5">
                <div className="font-semibold">{r.unit.name}</div>
                {r.unit.location && (
                  <div className="text-xs text-muted-foreground">
                    {r.unit.location}
                  </div>
                )}
              </div>
              <div className="col-span-3 text-right font-medium">
                {r.value.cartons.toLocaleString()}
              </div>
              <div className="col-span-4 text-right font-medium">
                {r.value.pcs.toLocaleString()}
              </div>
            </div>
          ))}
        </div>
        <div className="grid grid-cols-12 gap-2 px-4 py-3 text-sm font-bold bg-primary/10 border-t border-border/60">
          <div className="col-span-5">Total</div>
          <div className="col-span-3 text-right">
            {total.cartons.toLocaleString()}
          </div>
          <div className="col-span-4 text-right">
            {total.pcs.toLocaleString()}
          </div>
        </div>
      </div>
    </div>
  );
}

function MetricCard({
  icon,
  label,
  value,
  tint,
  border,
  onClick,
}: {
  icon: React.ReactNode;
  label: string;
  value: Stats;
  tint: string;
  border: string;
  onClick: () => void;
}) {
  return (
    <button
      onClick={onClick}
      className={`text-left rounded-2xl bg-card p-5 border ${border} shadow-[0_4px_20px_rgba(0,0,0,0.25)] flex flex-col gap-2 hover:brightness-110 transition-all`}
    >
      <div className="flex items-center justify-between">
        <span className="text-xs tracking-wider opacity-90">{label}</span>
        <span className={`opacity-90 ${tint}`}>{icon}</span>
      </div>
      <div className={`text-3xl font-bold mt-2 ${tint}`}>
        {value.cartons.toLocaleString()}
      </div>
      <div className="text-xs opacity-80">
        <span className="text-foreground font-semibold">
          {value.pcs.toLocaleString()}
        </span>{" "}
        pcs
      </div>
    </button>
  );
}

function Stat({
  label,
  value,
  tint,
}: {
  label: string;
  value: Stats;
  tint: string;
}) {
  return (
    <div className="bg-muted/50 rounded-md py-1.5 text-center">
      <div className="text-[10px] text-muted-foreground tracking-wide mb-1">
        {label}
      </div>
      <div className={`font-bold ${tint} text-lg`}>
        {value.cartons.toLocaleString()}
      </div>
      <div className="text-[10px] text-muted-foreground">
        {value.pcs.toLocaleString()} pcs
      </div>
    </div>
  );
}
