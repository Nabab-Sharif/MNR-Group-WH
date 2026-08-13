import { useMemo, useState } from "react";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogFooter,
  DialogDescription,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  Pencil,
  Trash2,
  Plus,
  FlaskConical,
  ShieldCheck,
  Truck,
  RotateCcw,
  Printer,
  Eye,
} from "lucide-react";
import { useAuth, isAdmin } from "@/contexts/AuthContext";
import { adminOperation } from "@/services/AdminService";
import { useAppDispatch } from "@/store/hooks";
import { entriesSlice } from "@/store/slices";
import { toast } from "sonner";
import { useConfirmDelete } from "@/components/ConfirmDeleteDialog";

interface Row {
  id?: string;
  cartons: number;
  pcs_per_ctn: number;
  location: string | null;
  rack: string | null;
  remarks: string | null;
}
export interface HistoryEntry {
  id: string;
  entry_date: string;
  entry_type: string;
  po_no: string | null;
  style: string | null;
  si_no: string | null;
  remarks: string | null;
  carton_rows: Row[];
}

interface Props {
  open: boolean;
  onOpenChange: (v: boolean) => void;
  type: "sample" | "inspection" | "ship";
  buyerName: string;
  entries: HistoryEntry[];
  onNew: () => void;
  onEdit: (e: HistoryEntry) => void;
  onChanged: () => void;
  /** View-only mode (management / store manager): history + details + print only */
  readOnly?: boolean;
}

const parseMeta = (r: string | null): Record<string, string> => {
  if (!r) return {};
  try {
    return JSON.parse(r);
  } catch {
    return {};
  }
};

const typeMeta = {
  sample: { icon: FlaskConical, label: "Sample", color: "text-violet-500" },
  inspection: {
    icon: ShieldCheck,
    label: "Inspection",
    color: "text-amber-500",
  },
  ship: { icon: Truck, label: "Shipment", color: "text-sky-500" },
} as const;

const fmtDT = (iso?: string) => {
  if (!iso) return "—";
  const d = new Date(iso);
  if (isNaN(d.getTime())) return "—";
  return d.toLocaleString(undefined, {
    dateStyle: "medium",
    timeStyle: "short",
  });
};

const buildDetailInfo = (type: Props["type"], entry: HistoryEntry, m: Record<string, string>) => {
  const info: Array<[string, string]> = [
    ["SI No", entry.si_no || "—"],
    ["Date", entry.entry_date || "—"],
    ["PO No", entry.po_no || "—"],
    ["Style", entry.style || "—"],
  ];

  if (type === "sample") {
    info.push(
      [
        "Receiver",
        m.receiver ? `${m.receiver}${m.phone ? " — " + m.phone : ""}` : "—",
      ],
      [
        "Department",
        m.dept ? `${m.dept}${m.unit_office ? " / " + m.unit_office : ""}` : "—",
      ],
      ["Destination", m.destination || "—"],
    );
  } else if (type === "inspection") {
    info.push(
      [
        "Receiver",
        m.receiver ? `${m.receiver}${m.phone ? " — " + m.phone : ""}` : "—",
      ],
      ["Dept", m.dept || "—"],
      ["Destination", m.destination || "—"],
    );
  } else if (type === "ship") {
    info.push(
      ["Destination Port", m.destination_port || "—"],
      ["Truck Number", m.truck_no || "—"],
      [
        "Driver",
        m.truck_no
          ? `${m.driver_name ? m.driver_name : "—"}${m.driver_phone ? " (" + m.driver_phone + ")" : ""}`
          : m.driver_name || "—",
      ],
      ["Export By", m.export_by || "—"],
      ["AR / Desh", m.ar_desh || "—"],
      ["Lock No", m.lock_no || "—"],
    );
  }

  info.push([
    "Issued At",
    fmtDT(m.issued_at),
  ]);
  info.push([
    "Last Return At",
    m.returned_at ? fmtDT(m.returned_at) : "—",
  ]);
  info.push(["Note", m.note || "—"]);

  return info;
};

const totalsFor = (e: HistoryEntry) => {
  const cartons = e.carton_rows.reduce((s, r) => s + (r.cartons || 0), 0);
  const pcs = e.carton_rows.reduce(
    (s, r) => s + (r.cartons || 0) * (r.pcs_per_ctn || 0),
    0,
  );
  return { cartons, pcs };
};

export default function SampleHistoryModal({
  open,
  onOpenChange,
  type,
  buyerName,
  entries,
  onNew,
  onEdit,
  onChanged,
  readOnly = false,
}: Props) {
  const { user } = useAuth();
  const dispatch = useAppDispatch();
  const meta = typeMeta[type];
  const Icon = meta.icon;
  const [returnDialog, setReturnDialog] = useState<{
    entry: HistoryEntry | null;
    ctn: string;
    pcs: string;
    remarks: string;
    newLocation: string;
  }>({ entry: null, ctn: "", pcs: "", remarks: "", newLocation: "" });
  const [detailDialogId, setDetailDialogId] = useState<string | null>(null);

  const canEdit = !readOnly && user && (isAdmin(user) || user.perm_edit || user.perm_issue);
  const canDelete = !readOnly && user && (isAdmin(user) || user.perm_delete);
  const canAdd = !readOnly && user && (isAdmin(user) || user.perm_add);
  const canUndoReturn =
    !readOnly && user && (isAdmin(user) || user.perm_undo_return);

  const sorted = useMemo(
    () =>
      [...entries].sort((a, b) =>
        (b.entry_date || "").localeCompare(a.entry_date || ""),
      ),
    [entries],
  );

  const liveOut = useMemo(() => {
    let cartons = 0,
      pcs = 0;
    sorted.forEach((e) => {
      const m = parseMeta(e.remarks);
      if (m.status === "returned") return;
      const t = totalsFor(e);
      const rCtn = Number(m.returned_ctn) || 0;
      const rPcs = Number(m.returned_pcs) || 0;
      cartons += Math.max(0, t.cartons - rCtn);
      pcs += Math.max(0, t.pcs - rPcs);
    });
    return { cartons, pcs };
  }, [sorted]);

  const remainingFor = (entry: HistoryEntry) => {
    const t = totalsFor(entry);
    const m = parseMeta(entry.remarks);
    return {
      cartons: Math.max(0, t.cartons - (Number(m.returned_ctn) || 0)),
      pcs: Math.max(0, t.pcs - (Number(m.returned_pcs) || 0)),
    };
  };

  const openReturnDialog = (entry: HistoryEntry) => {
    const rem = remainingFor(entry);
    setReturnDialog({
      entry,
      ctn: String(rem.cartons),
      pcs: String(rem.pcs),
      remarks: "",
      newLocation: "",
    });
  };

  const submitReturn = async () => {
    if (!user || !returnDialog.entry) return;
    const rCtn = Number(returnDialog.ctn) || 0;
    const rPcs = Number(returnDialog.pcs) || 0;
    const rem = remainingFor(returnDialog.entry);
    if (rCtn < 0 || rPcs < 0) {
      toast.error("Negative values are not allowed");
      return;
    }
    if (rCtn <= 0 && rPcs <= 0) {
      toast.error("Enter return CTN or PCS");
      return;
    }

    if (rCtn > rem.cartons) {
      toast.error(
        `❌ Cannot return ${rCtn} CTN — only ${rem.cartons} CTN pending`,
      );
      return;
    }
    if (rPcs > rem.pcs) {
      toast.error(
        `❌ Cannot return ${rPcs.toLocaleString()} pcs — only ${rem.pcs.toLocaleString()} pcs pending`,
      );
      return;
    }
    try {
      const m = parseMeta(returnDialog.entry.remarks);
      const t = totalsFor(returnDialog.entry);
      const prevCtn = Number(m.returned_ctn) || 0;
      const prevPcs = Number(m.returned_pcs) || 0;
      const totalReturnedCtn = prevCtn + rCtn;
      const totalReturnedPcs = prevPcs + rPcs;
      m.returned_ctn = String(totalReturnedCtn);
      m.returned_pcs = String(totalReturnedPcs);
      m.returned_at = new Date().toISOString();
      m.status =
        totalReturnedCtn >= t.cartons && totalReturnedPcs >= t.pcs
          ? "returned"
          : "partial_returned";

      // Append event to log (kept in meta.return_log JSON string)
      let log: any[] = [];
      try {
        log = m.return_log ? JSON.parse(m.return_log) : [];
      } catch {}
      log.push({
        at: m.returned_at,
        ctn: rCtn,
        pcs: rPcs,
        remarks: returnDialog.remarks || "",
        new_location: returnDialog.newLocation || "",
      });
      m.return_log = JSON.stringify(log);

      const updated = await adminOperation({
        action: "update",
        table: "carton_entries",
        data: {
          id: returnDialog.entry.id,
          updates: { remarks: JSON.stringify(m) },
        },
        userId: user.id,
      });
      // Optimistic Redux update — totals reflect immediately without waiting for realtime
      if (updated) dispatch(entriesSlice.actions.upsertOne(updated));
      toast.success(
        m.status === "returned"
          ? "✅ Return complete — stock restored"
          : `↩️ Return pending — ${Math.max(0, t.cartons - totalReturnedCtn)} CTN / ${Math.max(0, t.pcs - totalReturnedPcs).toLocaleString()} pcs still pending`,
      );
      setReturnDialog({
        entry: null,
        ctn: "",
        pcs: "",
        remarks: "",
        newLocation: "",
      });
      onChanged();
    } catch (e: any) {
      toast.error(e.message);
    }
  };

  const undoReturn = async (entry: HistoryEntry) => {
    if (!user) return;
    try {
      const m = parseMeta(entry.remarks);
      delete m.status;
      delete m.returned_at;
      delete m.returned_ctn;
      delete m.returned_pcs;
      delete m.return_log;
      const updated = await adminOperation({
        action: "update",
        table: "carton_entries",
        data: { id: entry.id, updates: { remarks: JSON.stringify(m) } },
        userId: user.id,
      });
      if (updated) dispatch(entriesSlice.actions.upsertOne(updated));
      toast.success("Return undone");
      onChanged();
    } catch (e: any) {
      toast.error(e.message);
    }
  };

  const { confirm: confirmDelete, dialog: confirmDeleteDialog } =
    useConfirmDelete();

  const remove = async (entry: HistoryEntry) => {
    if (!user) return;
    if (
      !(await confirmDelete({
        title: "Delete this issue entry?",
        description:
          "This issue record will be moved to the recycle bin and its quantities will be returned to stock calculations.",
        target: `${entry.po_no || "-"} / ${entry.style || "-"}`,
        confirmLabel: "Delete issue",
        note: "Recoverable from Recycle Bin in the admin panel.",
      }))
    )
      return;
    try {
      await adminOperation({
        action: "soft-delete",
        table: "carton_entries",
        data: { id: entry.id },
        userId: user.id,
      });
      toast.success("Deleted");
      onChanged();
    } catch (e: any) {
      toast.error(e.message);
    }
  };

  const printEntry = (entry: HistoryEntry) => {
    const m = parseMeta(entry.remarks);
    const returned = m.status === "returned";
    const partial = m.status === "partial_returned";
    const t = totalsFor(entry);
    const rCtn = Number(m.returned_ctn) || 0;
    const rPcs = Number(m.returned_pcs) || 0;
    const pendingCtn = Math.max(0, t.cartons - rCtn);
    const pendingPcs = Math.max(0, t.pcs - rPcs);
    const statusLabel = returned
      ? "Returned"
      : partial
        ? "Pending Return"
        : "Out";
    const statusColor = returned ? "#10b981" : partial ? "#f59e0b" : "#f97316";
    const rowsHtml = entry.carton_rows
      .map(
        (r) => `
      <tr>
        <td>${r.location || "-"}</td>
        <td>${r.rack || "-"}</td>
        <td class="num">${r.cartons}</td>
        <td class="num">${r.pcs_per_ctn}</td>
        <td class="num">${((r.cartons || 0) * (r.pcs_per_ctn || 0)).toLocaleString()}</td>
      </tr>`,
      )
      .join("");
    const metaHtml = type === "ship"
      ? `
            ${m.destination_port ? `<div><span class="k">Destination Port</span><span class="v">${m.destination_port}</span></div>` : ""}
            ${m.truck_no ? `<div><span class="k">Truck</span><span class="v">${m.truck_no}${m.driver_name ? " — " + m.driver_name : ""}${m.driver_phone ? " (" + m.driver_phone + ")" : ""}</span></div>` : ""}
            ${m.lock_no ? `<div><span class="k">Lock No</span><span class="v">${m.lock_no}</span></div>` : ""}
            ${m.export_by ? `<div><span class="k">Export By</span><span class="v">${m.export_by}</span></div>` : ""}
            ${m.ar_desh ? `<div><span class="k">AR / Desh</span><span class="v">${m.ar_desh}</span></div>` : ""}
          `
      : `
            ${m.receiver ? `<div><span class="k">Receiver</span><span class="v">${m.receiver}${m.phone ? " — " + m.phone : ""}</span></div>` : ""}
            ${m.dept ? `<div><span class="k">Department</span><span class="v">${m.dept}${m.unit_office ? " / " + m.unit_office : ""}</span></div>` : ""}
            ${m.destination ? `<div><span class="k">Destination</span><span class="v">${m.destination}</span></div>` : ""}
          `;

    const html = `<!doctype html><html><head><title>${meta.label} Issue — ${buyerName}</title>
      <style>
        *{box-sizing:border-box}
 body{font-family:'Segoe UI',system-ui,-apple-system,Roboto,sans-serif;padding:0;margin:0;color:#111827;background:#f9fafb}
        .page{max-width:800px;margin:0 auto;padding:32px;background:#fff;min-height:100vh}
        .header{display:flex;justify-content:space-between;align-items:flex-start;border-bottom:3px solid ${statusColor};padding-bottom:16px;margin-bottom:20px}
        .brand h1{margin:0 0 4px;font-size:22px;font-weight:700;letter-spacing:-.02em}
        .brand .sub{color:#6b7280;font-size:13px;font-weight:500}
        .badge{display:inline-block;padding:6px 14px;border-radius:999px;font-size:11px;font-weight:700;letter-spacing:.08em;color:#fff;background:${statusColor};box-shadow:0 2px 4px rgba(0,0,0,.1)}
        .totals{display:grid;grid-template-columns:repeat(3,1fr);gap:12px;margin:16px 0 20px}
        .stat{border:1px solid #e5e7eb;border-radius:10px;padding:12px 14px;background:#f9fafb}
        .stat .lbl{font-size:10px;letter-spacing:.08em;color:#6b7280;font-weight:600;margin-bottom:4px}
        .stat .val{font-size:18px;font-weight:700;color:#111827}
        .stat .sub{font-size:11px;color:#6b7280;margin-top:2px}
        .stat.issued{border-color:#fed7aa;background:#fff7ed}
        .stat.returned{border-color:#a7f3d0;background:#ecfdf5}
        .stat.pending{border-color:#fde68a;background:#fffbeb}
        .meta{display:grid;grid-template-columns:1fr 1fr;gap:8px 20px;margin:16px 0;padding:14px 16px;border:1px solid #e5e7eb;border-radius:10px;background:#f9fafb;font-size:12px}
        .meta div{display:flex;gap:6px}
        .meta .k{color:#6b7280;font-weight:600;min-width:100px}
        .meta .v{color:#111827;font-weight:500}
 table{width:100%;border-collapse:collapse;margin-top:8px;font-size:12px;border-radius:8px;overflow:hidden;box-shadow:0 0 0 1px #e5e7eb}
 th,td{padding:10px 12px;text-align:left;border-bottom:1px solid #e5e7eb}
 th{background:#111827;color:#fff;font-size:10px;letter-spacing:.08em;font-weight:700}
 tbody tr:nth-child(even){background:#f9fafb}
 td.num,th.num{text-align:right;font-variant-numeric:tabular-nums}
        .grand{margin-top:14px;padding:14px 18px;border-radius:10px;background:linear-gradient(90deg,${statusColor}15,${statusColor}05);border:1px solid ${statusColor}40;display:flex;justify-content:space-between;align-items:center}
        .grand .lbl{font-size:11px;letter-spacing:.1em;color:#6b7280;font-weight:700}
        .grand .val{font-size:18px;font-weight:800;color:${statusColor}}
        .foot{margin-top:24px;padding-top:14px;border-top:1px dashed #d1d5db;font-size:10px;color:#9ca3af;text-align:center;letter-spacing:.05em}
        @media print{body{background:#fff}.page{padding:16px;max-width:100%}}
      </style></head><body>
        <div class="page">
          <div class="header">
            <div class="brand">
              <h1>${meta.label} Issue Slip</h1>
              <div class="sub">${buyerName}${entry.po_no ? ` &nbsp;•&nbsp; PO: <b>${entry.po_no}</b>` : ""}${entry.style ? ` &nbsp;•&nbsp; Style: <b>${entry.style}</b>` : ""}${entry.si_no ? ` &nbsp;•&nbsp; SI: <b>${entry.si_no}</b>` : ""}</div>
            </div>
            <div class="badge">${statusLabel}</div>
          </div>

          <div class="totals">
            <div class="stat issued">
              <div class="lbl">Issued</div>
              <div class="val">${t.cartons} CTN</div>
              <div class="sub">${t.pcs.toLocaleString()} pcs</div>
            </div>
            <div class="stat returned">
              <div class="lbl">Returned</div>
              <div class="val">${returned ? t.cartons : rCtn} CTN</div>
              <div class="sub">${(returned ? t.pcs : rPcs).toLocaleString()} pcs</div>
            </div>
            <div class="stat pending">
              <div class="lbl">Pending</div>
              <div class="val">${returned ? 0 : pendingCtn} CTN</div>
              <div class="sub">${returned ? 0 : pendingPcs.toLocaleString()} pcs</div>
            </div>
          </div>

          <div class="meta">
            ${m.receiver ? `<div><span class="k">Receiver</span><span class="v">${m.receiver}${m.phone ? " — " + m.phone : ""}</span></div>` : ""}
            ${m.dept ? `<div><span class="k">Department</span><span class="v">${m.dept}${m.unit_office ? " / " + m.unit_office : ""}</span></div>` : ""}
            ${m.destination ? `<div><span class="k">Destination</span><span class="v">${m.destination}</span></div>` : ""}
            ${m.truck_no ? `<div><span class="k">Truck</span><span class="v">${m.truck_no}${m.driver_name ? " — " + m.driver_name : ""}${m.driver_phone ? " (" + m.driver_phone + ")" : ""}</span></div>` : ""}
            ${m.lock_no ? `<div><span class="k">Lock No</span><span class="v">${m.lock_no}</span></div>` : ""}
            ${m.export_by ? `<div><span class="k">Export By</span><span class="v">${m.export_by}</span></div>` : ""}
            ${m.ar_desh ? `<div><span class="k">AR / Desh</span><span class="v">${m.ar_desh}</span></div>` : ""}

            <div><span class="k">Issued At</span><span class="v">${fmtDT(m.issued_at)}</span></div>
            ${returned || partial ? `<div><span class="k">Returned At</span><span class="v">${fmtDT(m.returned_at)}</span></div>` : ""}
            ${m.note ? `<div style="grid-column:1/-1"><span class="k">Note</span><span class="v">${m.note}</span></div>` : ""}
          </div>

          <table>
            <thead><tr><th>Location</th><th>Rack</th><th class="num">CTN</th><th class="num">Pcs/Ctn</th><th class="num">Total Pcs</th></tr></thead>
            <tbody>${rowsHtml}</tbody>
          </table>

          <div class="grand">
            <span class="lbl">Grand Total</span>
            <span class="val">${t.cartons} CTN &nbsp;/&nbsp; ${t.pcs.toLocaleString()} pcs</span>
          </div>

          <div class="foot">Generated ${new Date().toLocaleString()} — MNR Warehouse Management</div>
        </div>
        <script>window.onload=()=>{window.print();setTimeout(()=>window.close(),300)}</script>
      </body></html>`;
    const w = window.open("", "_blank", "width=900,height=700");
    if (!w) {
      toast.error("Popup blocked");
      return;
    }
    w.document.write(html);
    w.document.close();
  };

  return (
    <>
      <Dialog open={open} onOpenChange={onOpenChange}>
        <DialogContent className="max-w-2xl max-h-[90vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <Icon className={`w-5 h-5 ${meta.color}`} />
              {meta.label} History — {buyerName}
            </DialogTitle>
          </DialogHeader>

          <div className="flex items-center gap-1 border-b border-border/60 -mt-2 mb-2">
            {canAdd && (
              <button
                type="button"
                onClick={onNew}
                className="px-2 sm:px-4 py-2 text-xs sm:text-sm font-semibold border-b-2 border-transparent text-muted-foreground hover:text-foreground"
              >
                New {meta.label}
              </button>
            )}
            <button
              type="button"
              className="px-4 py-2 text-sm font-semibold border-b-2 border-primary text-primary"
            >
              {meta.label} History
              {sorted.length > 0 && (
                <span className="ml-2 inline-flex items-center justify-center min-w-[20px] h-5 px-1.5 rounded-full bg-muted text-xs font-bold">
                  {sorted.length}
                </span>
              )}
            </button>
          </div>

          <div className="space-y-3">
            {sorted.length === 0 && (
              <div className="text-center py-8 text-muted-foreground text-sm">
                No {meta.label.toLowerCase()} history yet.
              </div>
            )}

            {sorted.map((e) => {
              const m = parseMeta(e.remarks);
              const returned = m.status === "returned";
              const t = totalsFor(e);
              const rCtn = Number(m.returned_ctn) || 0;
              const rPcs = Number(m.returned_pcs) || 0;
              const partial = m.status === "partial_returned";
              const pending = {
                cartons: Math.max(0, t.cartons - rCtn),
                pcs: Math.max(0, t.pcs - rPcs),
              };
              const statusLabel = returned
                ? "Return Done"
                : partial
                  ? "Return Pending"
                  : "Out";
              const statusBg = returned
                ? "bg-emerald-500"
                : partial
                  ? "bg-amber-500"
                  : "bg-orange-500";
              const cardTint = returned
                ? "border-emerald-500/40 bg-emerald-500/5"
                : partial
                  ? "border-amber-500/40 bg-amber-500/5"
                  : "border-orange-500/40 bg-orange-500/5";
              return (
                <div key={e.id} className={`rounded-lg border p-3 ${cardTint}`}>
                  <div className="flex items-start justify-between gap-2 mb-2">
                    <div>
                      <div className="flex items-center gap-2 mb-1 flex-wrap">
                        <button
                          type="button"
                          disabled={returned || !canEdit}
                          onClick={() =>
                            !returned && canEdit && openReturnDialog(e)
                          }
                          className={`text-[10px] font-bold tracking-wider px-2 py-0.5 rounded ${statusBg} text-white ${!returned && canEdit ? "hover:opacity-90 cursor-pointer" : "cursor-default"}`}
                          title={
                            !returned && canEdit ? "Click to record return" : ""
                          }
                        >
                          {statusLabel}
                        </button>
                        <span className="text-sm font-semibold text-foreground">
                          {t.cartons} CTN / {t.pcs.toLocaleString()} pcs
                        </span>
                        {partial && (
                          <span className="text-[11px] font-semibold text-amber-600 dark:text-amber-400">
                            · Pending {pending.cartons} CTN /{" "}
                            {pending.pcs.toLocaleString()} pcs
                          </span>
                        )}
                      </div>
                      <div className="text-xs text-muted-foreground space-y-0.5">
                        {type !== "ship" ? (
                          <>
                            {m.receiver && (
                              <div>
                                Receiver:{" "}
                                <span className="text-foreground">
                                  {m.receiver}
                                </span>
                                {m.phone ? ` — ${m.phone}` : ""}
                              </div>
                            )}
                            {m.dept && (
                              <div>
                                Dept:{" "}
                                <span className="text-foreground">{m.dept}</span>
                                {m.unit_office ? ` / ${m.unit_office}` : ""}
                              </div>
                            )}
                            {m.destination && (
                              <div>
                                Destination:{" "}
                                <span className="text-foreground">
                                  {m.destination}
                                </span>
                              </div>
                            )}
                          </>
                        ) : (
                          <>
                            {m.destination_port && (
                              <div>
                                Destination Port:{" "}
                                <span className="text-foreground">
                                  {m.destination_port}
                                </span>
                              </div>
                            )}
                            {m.truck_no && (
                              <div>
                                Truck:{" "}
                                <span className="text-foreground">
                                  {m.truck_no}
                                </span>
                                {m.driver_name ? ` — ${m.driver_name}` : ""}
                                {m.driver_phone ? ` (${m.driver_phone})` : ""}
                              </div>
                            )}
                            {m.lock_no && (
                              <div>
                                Lock No:{" "}
                                <span className="text-foreground">{m.lock_no}</span>
                              </div>
                            )}
                            {m.export_by && (
                              <div>
                                Export By:{" "}
                                <span className="text-foreground">
                                  {m.export_by}
                                </span>
                              </div>
                            )}
                            {m.ar_desh && (
                              <div>
                                AR / Desh:{" "}
                                <span className="text-foreground">{m.ar_desh}</span>
                              </div>
                            )}
                          </>
                        )}

                        <div>
                          Issued:{" "}
                          <span className="text-foreground">
                            {fmtDT(m.issued_at)}
                          </span>
                        </div>
                        {returned && (
                          <div>
                            Returned:{" "}
                            <span className="text-foreground">
                              {fmtDT(m.returned_at)}
                            </span>
                          </div>
                        )}
                        {m.note && (
                          <div>
                            Note:{" "}
                            <span className="text-foreground">{m.note}</span>
                          </div>
                        )}
                      </div>
                    </div>
                    <div className="flex flex-col gap-1 shrink-0">
                      <Button
                        size="sm"
                        variant="ghost"
                        className="h-7 text-xs"
                        onClick={() => setDetailDialogId(e.id)}
                      >
                        <Eye className="w-3 h-3 mr-1" /> Details
                      </Button>
                      {!returned && canEdit && (
                        <Button
                          size="sm"
                          variant="secondary"
                          className="h-7 text-xs"
                          onClick={() => openReturnDialog(e)}
                        >
                          <RotateCcw className="w-3 h-3 mr-1" />{" "}
                          {partial ? "Return Pending" : "Mark Returned"}
                        </Button>
                      )}
                      {returned && (
                        <Button
                          size="sm"
                          variant="secondary"
                          disabled
                          className="h-7 text-xs !opacity-100 bg-emerald-500/15 text-emerald-600 dark:text-emerald-400"
                        >
                          <RotateCcw className="w-3 h-3 mr-1" /> Return Done
                        </Button>
                      )}
                      {returned && canUndoReturn && (
                        <Button
                          size="sm"
                          variant="ghost"
                          className="h-7 text-xs"
                          onClick={() => undoReturn(e)}
                        >
                          Undo Return
                        </Button>
                      )}
                      {canEdit && (
                        <Button
                          size="sm"
                          variant="ghost"
                          className="h-7 text-xs"
                          onClick={() => onEdit(e)}
                        >
                          <Pencil className="w-3 h-3 mr-1" /> Edit
                        </Button>
                      )}
                      <Button
                        size="sm"
                        variant="ghost"
                        className="h-7 text-xs"
                        onClick={() => printEntry(e)}
                      >
                        <Printer className="w-3 h-3 mr-1" /> Print
                      </Button>
                      {canDelete && (
                        <Button
                          size="sm"
                          variant="ghost"
                          className="h-7 text-xs text-destructive hover:text-destructive"
                          onClick={() => remove(e)}
                        >
                          <Trash2 className="w-3 h-3 mr-1" /> Delete
                        </Button>
                      )}
                    </div>
                  </div>
                </div>
              );
            })}

            <div className="mt-4 p-3 rounded-lg bg-primary/10 border border-primary/30 flex items-center justify-between">
              <span className="text-sm font-semibold text-foreground tracking-wider">
                Out (Live) Total
              </span>
              <span className="text-base sm:text-lg font-bold text-primary">
                {liveOut.cartons} CTN / {liveOut.pcs.toLocaleString()} pcs
              </span>
            </div>
          </div>

          <DialogFooter>
            <Button variant="ghost" onClick={() => onOpenChange(false)}>
              Close
            </Button>
            {canAdd && (
              <Button
                onClick={onNew}
                className="bg-primary hover:bg-primary/90"
              >
                <Plus className="w-4 h-4 mr-1" /> New {meta.label}
              </Button>
            )}
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog
        open={!!returnDialog.entry}
        onOpenChange={(v) =>
          !v &&
          setReturnDialog({
            entry: null,
            ctn: "",
            pcs: "",
            remarks: "",
            newLocation: "",
          })
        }
      >
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle>Return {meta.label}</DialogTitle>
            <DialogDescription>
              Enter the quantity being returned. Stock will be restored
              automatically.
            </DialogDescription>
          </DialogHeader>
          {returnDialog.entry &&
            (() => {
              const entry = returnDialog.entry;
              const t = totalsFor(entry);
              const m = parseMeta(entry.remarks);
              const alreadyReturnedCtn = Number(m.returned_ctn) || 0;
              const alreadyReturnedPcs = Number(m.returned_pcs) || 0;
              const rem = remainingFor(entry);
              const locations = entry.carton_rows
                .map((r) => r.location)
                .filter(Boolean) as string[];
              return (
                <div className="space-y-3">
                  <div className="p-3 rounded-lg bg-muted/50 border border-border/60 text-xs space-y-1">
                    <div>
                      Originally issued:{" "}
                      <span className="font-bold text-foreground">
                        {t.cartons} CTN / {t.pcs.toLocaleString()} pcs
                      </span>
                    </div>
                    {alreadyReturnedCtn > 0 && (
                      <div>
                        Already returned:{" "}
                        <span className="font-bold text-emerald-500">
                          {alreadyReturnedCtn} CTN /{" "}
                          {alreadyReturnedPcs.toLocaleString()} pcs
                        </span>
                      </div>
                    )}
                    <div>
                      Remaining out:{" "}
                      <span className="font-bold text-orange-500">
                        {rem.cartons} CTN / {rem.pcs.toLocaleString()} pcs
                      </span>
                    </div>
                    {locations.length > 0 && (
                      <div>
                        Issued from:{" "}
                        <span className="text-foreground">
                          {locations.join(", ")}
                        </span>
                      </div>
                    )}
                  </div>
                  <div className="grid grid-cols-2 gap-3">
                    <div>
                      <label className="text-[10px] font-semibold text-muted-foreground mb-1 block">
                        Return CTN{" "}
                        <span className="text-amber-600">
                          (max {rem.cartons})
                        </span>
                      </label>
                      <Input
                        type="number"
                        min="0"
                        max={rem.cartons}
                        value={returnDialog.ctn}
                        onKeyDown={(e) => {
                          if (e.key === "-" || e.key === "e")
                            e.preventDefault();
                        }}
                        onChange={(e) => {
                          const raw = e.target.value;
                          if (raw === "") {
                            setReturnDialog((p) => ({ ...p, ctn: "" }));
                            return;
                          }
                          const n = Math.max(0, Number(raw) || 0);
                          setReturnDialog((p) => ({
                            ...p,
                            ctn: String(Math.min(n, rem.cartons)),
                          }));
                        }}
                      />
                    </div>
                    <div>
                      <label className="text-[10px] font-semibold text-muted-foreground mb-1 block">
                        Return PCS{" "}
                        <span className="text-amber-600">
                          (max {rem.pcs.toLocaleString()})
                        </span>
                      </label>
                      <Input
                        type="number"
                        min="0"
                        max={rem.pcs}
                        value={returnDialog.pcs}
                        onKeyDown={(e) => {
                          if (e.key === "-" || e.key === "e")
                            e.preventDefault();
                        }}
                        onChange={(e) => {
                          const raw = e.target.value;
                          if (raw === "") {
                            setReturnDialog((p) => ({ ...p, pcs: "" }));
                            return;
                          }
                          const n = Math.max(0, Number(raw) || 0);
                          setReturnDialog((p) => ({
                            ...p,
                            pcs: String(Math.min(n, rem.pcs)),
                          }));
                        }}
                      />

                    </div>
                  </div>
                  <div>
                    <label className="text-[10px] font-semibold text-muted-foreground mb-1 block">
                      New Location (Optional)
                    </label>
                    <Input
                      placeholder="Where returned stock is placed (optional)"
                      value={returnDialog.newLocation}
                      onChange={(e) =>
                        setReturnDialog((p) => ({
                          ...p,
                          newLocation: e.target.value,
                        }))
                      }
                    />
                  </div>
                  <div>
                    <label className="text-[10px] font-semibold text-muted-foreground mb-1 block">
                      Return Remarks
                    </label>
                    <textarea
                      value={returnDialog.remarks}
                      onChange={(e) =>
                        setReturnDialog((p) => ({
                          ...p,
                          remarks: e.target.value,
                        }))
                      }
                      rows={2}
                      className="w-full rounded-md border border-border/60 bg-background px-3 py-2 text-sm focus:border-primary focus:outline-none focus:ring-2 focus:ring-primary/20 resize-none"
                      placeholder="Reason / condition / notes..."
                    />
                  </div>
                </div>
              );
            })()}
          <DialogFooter>
            <Button
              variant="ghost"
              onClick={() =>
                setReturnDialog({
                  entry: null,
                  ctn: "",
                  pcs: "",
                  remarks: "",
                  newLocation: "",
                })
              }
            >
              Cancel
            </Button>
            <Button onClick={submitReturn}>Confirm Return</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog
        open={!!detailDialogId}
        onOpenChange={(v) => !v && setDetailDialogId(null)}
      >
        <DialogContent className="w-[95vw] max-w-2xl max-h-[90vh] overflow-y-auto p-3 sm:p-6">
          <DialogHeader>
            <DialogTitle className="text-sm sm:text-lg flex items-center gap-2">
              <Icon className={`w-4 h-4 ${meta.color}`} /> {meta.label} Details
            </DialogTitle>
            <DialogDescription className="text-[11px] sm:text-sm">
              Full issue, return and location breakdown for this record.
            </DialogDescription>
          </DialogHeader>
          {detailDialogId &&
            (() => {
              const detailDialog = entries.find((e) => e.id === detailDialogId);
              if (!detailDialog)
                return (
                  <div className="text-muted-foreground">Entry not found</div>
                );
              const t = totalsFor(detailDialog);
              const m = parseMeta(detailDialog.remarks);
              const rCtn = Number(m.returned_ctn || 0);
              const rPcs = Number(m.returned_pcs || 0);
              const fullyReturned = m.status === "returned";
              const returnedCtn = fullyReturned ? t.cartons : rCtn;
              const returnedPcs = fullyReturned ? t.pcs : rPcs;
              const pendingCtn = Math.max(0, t.cartons - returnedCtn);
              const pendingPcs = Math.max(0, t.pcs - returnedPcs);
              let log: any[] = [];
              try {
                log = m.return_log ? JSON.parse(m.return_log) : [];
              } catch {
                log = [];
              }
              const info = buildDetailInfo(type, detailDialog, m);
              return (
                <div className="space-y-3 text-xs sm:text-sm">
                  <div className="grid grid-cols-3 gap-2 sm:gap-3">
                    <div className="p-2 sm:p-3 rounded-lg border border-orange-500/40 bg-orange-500/5">
                      <div className="text-[9px] sm:text-[10px] font-semibold text-muted-foreground">
                        Issued
                      </div>
                      <div className="text-sm sm:text-lg font-bold">
                        {t.cartons} CTN
                      </div>
                      <div className="text-[10px] sm:text-xs text-muted-foreground">
                        {t.pcs.toLocaleString()} pcs
                      </div>
                    </div>
                    <div className="p-2 sm:p-3 rounded-lg border border-emerald-500/40 bg-emerald-500/5">
                      <div className="text-[9px] sm:text-[10px] font-semibold text-muted-foreground">
                        Returned
                      </div>
                      <div className="text-sm sm:text-lg font-bold">
                        {returnedCtn} CTN
                      </div>
                      <div className="text-[10px] sm:text-xs text-muted-foreground">
                        {returnedPcs.toLocaleString()} pcs
                      </div>
                    </div>
                    <div className="p-2 sm:p-3 rounded-lg border border-amber-500/40 bg-amber-500/5">
                      <div className="text-[9px] sm:text-[10px] font-semibold text-muted-foreground">
                        Pending
                      </div>
                      <div className="text-sm sm:text-lg font-bold">
                        {pendingCtn} CTN
                      </div>
                      <div className="text-[10px] sm:text-xs text-muted-foreground">
                        {pendingPcs.toLocaleString()} pcs
                      </div>
                    </div>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5 sm:gap-2">
                    {info.map(([k, v]) => (
                      <div
                        key={k}
                        className="flex items-start justify-between gap-2 rounded-md border border-border/60 bg-muted/30 px-2 py-1.5"
                      >
                        <span className="text-[10px] sm:text-xs tracking-wide text-muted-foreground shrink-0">
                          {k}
                        </span>
                        <span className="text-[11px] sm:text-sm text-foreground text-right break-words">
                          {v}
                        </span>
                      </div>
                    ))}
                  </div>

                  <div>
                    <div className="text-[10px] sm:text-xs tracking-wide text-muted-foreground font-semibold mb-1">
                      Location Breakdown
                    </div>
                    <div className="overflow-x-auto rounded-md border border-border/60">
                      <table className="w-full text-[10px] sm:text-xs">
                        <thead className="bg-muted/60 text-muted-foreground  ">
                          <tr>
                            <th className="px-2 py-1.5 text-left">Location</th>
                            <th className="px-2 py-1.5 text-left">Rack</th>
                            <th className="px-2 py-1.5 text-right">CTN</th>
                            <th className="px-2 py-1.5 text-right">Pcs/Ctn</th>
                            <th className="px-2 py-1.5 text-right">
                              Total Pcs
                            </th>
                          </tr>
                        </thead>
                        <tbody>
                          {detailDialog.carton_rows.map((r, i) => (
                            <tr
                              key={r.id || i}
                              className="border-t border-border/60"
                            >
                              <td className="px-2 py-1.5">
                                {r.location || "—"}
                              </td>
                              <td className="px-2 py-1.5">{r.rack || "—"}</td>
                              <td className="px-2 py-1.5 text-right">
                                {r.cartons || 0}
                              </td>
                              <td className="px-2 py-1.5 text-right">
                                {r.pcs_per_ctn || 0}
                              </td>
                              <td className="px-2 py-1.5 text-right font-semibold">
                                {(
                                  (r.cartons || 0) * (r.pcs_per_ctn || 0)
                                ).toLocaleString()}
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  </div>

                  {log.length > 0 && (
                    <div>
                      <div className="text-[10px] sm:text-xs tracking-wide text-muted-foreground font-semibold mb-1">
                        Return History
                      </div>
                      <ul className="space-y-1">
                        {log.map((ev, i) => (
                          <li
                            key={i}
                            className="rounded-md border border-emerald-500/30 bg-emerald-500/5 px-2 py-1.5 text-[10px] sm:text-xs"
                          >
                            <div className="font-semibold text-foreground">
                              {ev.ctn || 0} CTN /{" "}
                              {(ev.pcs || 0).toLocaleString()} pcs
                            </div>
                            <div className="text-muted-foreground">
                              {fmtDT(ev.at)}
                              {ev.new_location
                                ? ` · to ${ev.new_location}`
                                : ""}
                            </div>
                            {ev.remarks && (
                              <div className="text-muted-foreground">
                                Note: {ev.remarks}
                              </div>
                            )}
                          </li>
                        ))}
                      </ul>
                    </div>
                  )}
                </div>
              );
            })()}
          <DialogFooter className="gap-2">
            {detailDialogId && (
              <Button
                variant="outline"
                size="sm"
                onClick={() => {
                  const e = entries.find((x) => x.id === detailDialogId);
                  if (e) printEntry(e);
                }}
              >
                <Printer className="w-3.5 h-3.5 mr-1" /> Print
              </Button>
            )}
            <Button
              variant="ghost"
              size="sm"
              onClick={() => setDetailDialogId(null)}
            >
              Close
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {confirmDeleteDialog}
    </>
  );
}
