import { useEffect, useMemo, useRef, useState } from "react";
import AppHeader from "@/components/AppHeader";
import { useAuth, isAdmin, isSuperAdmin } from "@/contexts/AuthContext";
import {
  adminOperation,
  bulkOperation,
  exportAll,
  importAll,
  listUsers,
  fetchAdminLists,
} from "@/services/AdminService";
import { subscribeOnline } from "@/lib/presence";
import { buildWorkbook, downloadBlob, readWorkbook } from "@/lib/excel";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogFooter,
} from "@/components/ui/dialog";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Checkbox } from "@/components/ui/checkbox";
import { Tabs, TabsList, TabsTrigger, TabsContent } from "@/components/ui/tabs";
import {
  Plus,
  Pencil,
  Trash2,
  RotateCcw,
  X,
  Download,
  Upload,
  Search,
  FileSpreadsheet,
} from "lucide-react";
import { toast } from "sonner";
import { useConfirmDelete } from "@/components/ConfirmDeleteDialog";
import { Navigate } from "react-router-dom";

interface Unit {
  id: string;
  name: string;
  location: string | null;
  is_deleted: boolean;
}
interface User {
  id: string;
  access_id: string;
  name: string;
  role: string;
  unit_id: string | null;
  phone: string | null;
  destination: string | null;
  is_active: boolean;
  is_deleted: boolean;
  perm_add: boolean;
  perm_add_buyer: boolean;
  perm_edit: boolean;
  perm_delete: boolean;
  perm_print: boolean;
  perm_excel: boolean;
  perm_delete_history: boolean;
  perm_clear_notifications: boolean;
  perm_issue: boolean;
  perm_undo_return: boolean;
  last_login_at?: string | null;
  last_login_browser?: string | null;
  last_login_device?: string | null;
  last_login_os?: string | null;
}

interface DeletedEntry {
  id: string;
  si_no: string | null;
  entry_type: string | null;
  entry_date: string | null;
  buyer_id: string | null;
  remarks: string | null;
  created_at: string | null;
}
interface DeletedBuyer {
  id: string;
  name: string;
  unit_id: string;
}

const PERMS: { key: keyof User; label: string }[] = [
  { key: "perm_add", label: "Add Entry" },
  { key: "perm_add_buyer", label: "Add Buyer" },
  { key: "perm_edit", label: "Edit" },
  { key: "perm_issue", label: "Issue (Sample / Inspection / Shipment)" },
  { key: "perm_undo_return", label: "Undo Return" },
  { key: "perm_delete", label: "Delete" },
  { key: "perm_print", label: "Print" },
  { key: "perm_excel", label: "Excel Export" },
  { key: "perm_delete_history", label: "Delete History" },
  { key: "perm_clear_notifications", label: "Clear Notifications" },
];

export default function Admin() {
  const { user, refresh } = useAuth();
  if (!isAdmin(user)) return <Navigate to="/" replace />;

  const [tab, setTab] = useState("units");
  const [units, setUnits] = useState<Unit[]>([]);
  const [users, setUsers] = useState<User[]>([]);
  const [deletedEntries, setDeletedEntries] = useState<DeletedEntry[]>([]);
  const [deletedBuyers, setDeletedBuyers] = useState<DeletedBuyer[]>([]);
  const [allBuyers, setAllBuyers] = useState<
    { id: string; name: string; unit_id: string }[]
  >([]);
  const [buyerNames, setBuyerNames] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);
  const [onlineIds, setOnlineIds] = useState<Set<string>>(new Set());
  const [excelUnitId, setExcelUnitId] = useState<string>("all");
  const [dateFrom, setDateFrom] = useState<string>("");
  const [dateTo, setDateTo] = useState<string>("");
  const inRange = (d?: string | null) => {
    if (!dateFrom && !dateTo) return true;
    const v = (d || "").slice(0, 10);
    if (!v) return false;
    if (dateFrom && v < dateFrom) return false;
    if (dateTo && v > dateTo) return false;
    return true;
  };
  const { confirm: confirmDel, dialog: delDialog } = useConfirmDelete();
  const fileRef = useRef<HTMLInputElement | null>(null);
  const excelFileRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => subscribeOnline(setOnlineIds), []);

  const load = async () => {
    const [lists, us] = await Promise.all([
      fetchAdminLists().catch(() => null),
      user ? listUsers(user.id).catch(() => []) : Promise.resolve([]),
    ]);
    const u = lists?.units || [];
    const deleted = lists?.deleted_entries || [];
    const dbuyers = lists?.deleted_buyers || [];
    const buyers = lists?.buyers || [];
    setUnits(u || []);
    setUsers((us as User[]) || []);
    setDeletedEntries(deleted || []);
    setDeletedBuyers((dbuyers as any) || []);
    setAllBuyers((buyers as any) || []);
    setBuyerNames(
      Object.fromEntries((buyers || []).map((b: any) => [b.id, b.name])),
    );
  };
  useEffect(() => {
    load();
  }, []);

  const handleExport = async () => {
    if (!user) return;
    setBusy(true);
    try {
      const data: any = await exportAll(user.id);
      if (dateFrom || dateTo) {
        const entries = (data.carton_entries || []).filter((e: any) =>
          inRange(e.entry_date),
        );
        const ids = new Set(entries.map((e: any) => e.id));
        data.carton_entries = entries;
        data.carton_rows = (data.carton_rows || []).filter((r: any) =>
          ids.has(r.entry_id),
        );
      }
      const blob = new Blob([JSON.stringify(data, null, 2)], {
        type: "application/json",
      });
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = `mnr-warehouse-backup-${new Date().toISOString().slice(0, 19).replace(/[:T]/g, "-")}.json`;
      a.click();
      URL.revokeObjectURL(url);
      toast.success("Exported full backup");
    } catch (e: any) {
      toast.error(e.message);
    } finally {
      setBusy(false);
    }
  };

  const handleImportPick = () => fileRef.current?.click();
  const handleImportFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file || !user) return;
    if (
      !confirm(
        "Import this backup? Existing rows with matching IDs will be overwritten.",
      )
    )
      return;
    setBusy(true);
    try {
      const text = await file.text();
      const payload = JSON.parse(text);
      const summary = await importAll(user.id, payload);
      toast.success(
        `Imported: ${Object.entries(summary || {})
          .map(([k, v]) => `${k}=${v}`)
          .join(", ")}`,
      );
      await load();
    } catch (e: any) {
      toast.error(e.message || "Import failed");
    } finally {
      setBusy(false);
    }
  };

  // Delete carton entries matching the current unit + date filters
  const handleDeleteFiltered = async () => {
    if (!user) return;
    if (!dateFrom && !dateTo) {
      toast.error("Select a date range first");
      return;
    }
    setBusy(true);
    try {
      const data: any = await exportAll(user.id);
      const unitScope = excelUnitId === "all" ? null : excelUnitId;
      const buyerIds = new Set(
        (data.buyers || [])
          .filter((b: any) => !unitScope || b.unit_id === unitScope)
          .map((b: any) => b.id),
      );
      const targets = (data.carton_entries || []).filter(
        (e: any) =>
          !e.is_deleted &&
          buyerIds.has(e.buyer_id) &&
          inRange(e.entry_date),
      );
      if (!targets.length) {
        toast.error("No entries match these filters");
        return;
      }
      const scopeLabel =
        units.find((u) => u.id === excelUnitId)?.name || "All Units";
      const ok = await confirmDel({
        title: "Delete filtered entries?",
        description:
          "All carton entries in the selected unit scope and date range will be moved to the Recycle Bin.",
        target: `${targets.length} entries · ${scopeLabel} · ${dateFrom || "start"} → ${dateTo || "today"}`,
        confirmLabel: "Delete entries",
        note: "Recoverable from Recycle Bin",
      });
      if (!ok) return;
      await bulkOperation({
        action: "bulk-soft-delete",
        table: "carton_entries",
        ids: targets.map((e: any) => e.id),
        userId: user.id,
      });
      toast.success(`Deleted ${targets.length} entries`);
      await load();
    } catch (e: any) {
      toast.error(e.message || "Delete failed");
    } finally {
      setBusy(false);
    }
  };



  const handleExcelExport = async () => {
    if (!user) return;
    setBusy(true);
    try {
      const data: any = await exportAll(user.id);
      const unitScope = excelUnitId === "all" ? null : excelUnitId;
      const unitsRows = (data.units || []).filter(
        (u: any) => !unitScope || u.id === unitScope,
      );
      const buyersRows = (data.buyers || []).filter(
        (b: any) => !unitScope || b.unit_id === unitScope,
      );
      const buyerIdSet = new Set(buyersRows.map((b: any) => b.id));
      const entriesRows = (data.carton_entries || []).filter(
        (e: any) =>
          (!unitScope || buyerIdSet.has(e.buyer_id)) && inRange(e.entry_date),
      );
      const entryIdSet = new Set(entriesRows.map((e: any) => e.id));
      const rowsRows = (data.carton_rows || []).filter((r: any) =>
        entryIdSet.has(r.entry_id),
      );
      const usersRows = (data.users || []).filter(
        (u: any) =>
          !unitScope ||
          u.unit_id === unitScope ||
          ["super_admin", "admin", "management"].includes(u.role),
      );
      const unitNameById = Object.fromEntries(
        (data.units || []).map((u: any) => [u.id, u.name]),
      );
      const buyerNameById = Object.fromEntries(
        (data.buyers || []).map((b: any) => [b.id, b.name]),
      );
      const scopeLabel = unitScope
        ? unitNameById[unitScope] || "Selected Unit"
        : "All Units";
      const stamp = new Date().toLocaleString();

      const blob = await buildWorkbook([
        {
          name: "Units",
          title: `MNR Warehouse — Units (${scopeLabel}) · ${stamp}`,
          columns: [
            { header: "Name", key: "name", width: 28 },
            { header: "Location", key: "location", width: 24 },
            { header: "Status", key: "status", width: 12 },
            { header: "Deleted", key: "is_deleted", width: 10 },
            { header: "Created", key: "created_at", width: 22 },
            { header: "ID", key: "id", width: 40 },
          ],
          rows: unitsRows.map((u: any) => ({
            ...u,
            status: u.status ? "Active" : "Inactive",
          })),
        },
        {
          name: "Buyers",
          title: `Buyers (${scopeLabel})`,
          columns: [
            { header: "Name", key: "name", width: 28 },
            { header: "Unit", key: "unit", width: 24 },
            { header: "Deleted", key: "is_deleted", width: 10 },
            { header: "Created", key: "created_at", width: 22 },
            { header: "ID", key: "id", width: 40 },
            { header: "Unit ID", key: "unit_id", width: 40 },
          ],
          rows: buyersRows.map((b: any) => ({
            ...b,
            unit: unitNameById[b.unit_id] || "",
          })),
        },
        {
          name: "Users",
          title: `Users (${scopeLabel})`,
          columns: [
            { header: "Access ID", key: "access_id", width: 16 },
            { header: "Name", key: "name", width: 24 },
            { header: "Role", key: "role", width: 16 },
            { header: "Unit", key: "unit", width: 20 },
            { header: "Phone", key: "phone", width: 16 },
            { header: "Active", key: "active", width: 10 },
            { header: "Online", key: "online", width: 10 },
            { header: "Perms", key: "perms", width: 40 },
            { header: "ID", key: "id", width: 40 },
          ],
          rows: usersRows.map((u: any) => ({
            ...u,
            unit: unitNameById[u.unit_id] || "",
            active: u.is_active ? "Yes" : "No",
            online: onlineIds.has(u.id) ? "Online" : "Offline",
            perms: PERMS.filter((p) => (u as any)[p.key])
              .map((p) => p.label)
              .join(", "),
          })),
        },
        {
          name: "Carton Entries",
          title: `Carton Entries (${scopeLabel})`,
          columns: [
            { header: "SI No", key: "si_no", width: 12 },
            { header: "Date", key: "entry_date", width: 14 },
            { header: "Type", key: "entry_type", width: 12 },
            { header: "Buyer", key: "buyer", width: 24 },
            { header: "PO No", key: "po_no", width: 16 },
            { header: "Style", key: "style", width: 18 },
            { header: "Challan", key: "challan", width: 16 },
            { header: "Remarks", key: "remarks", width: 26 },
            { header: "Deleted", key: "is_deleted", width: 10 },
            { header: "Created", key: "created_at", width: 22 },
            { header: "ID", key: "id", width: 40 },
          ],
          rows: entriesRows.map((e: any) => ({
            ...e,
            buyer: buyerNameById[e.buyer_id] || "",
          })),
        },
        {
          name: "Carton Rows",
          title: `Carton Rows (${scopeLabel})`,
          columns: [
            { header: "Entry ID", key: "entry_id", width: 40 },
            { header: "Cartons", key: "cartons", width: 12 },
            { header: "Pcs / Ctn", key: "pcs_per_ctn", width: 12 },
            { header: "Total Pcs", key: "total_pcs", width: 14 },
            { header: "Location", key: "location", width: 20 },
            { header: "Rack", key: "rack", width: 14 },
            { header: "Remarks", key: "remarks", width: 24 },
            { header: "Created", key: "created_at", width: 22 },
            { header: "ID", key: "id", width: 40 },
          ],
          rows: rowsRows.map((r: any) => ({
            ...r,
            total_pcs: (r.cartons || 0) * (r.pcs_per_ctn || 0),
          })),
        },
      ]);
      downloadBlob(
        blob,
        `mnr-warehouse-${excelUnitId === "all" ? "all" : (unitNameById[excelUnitId] || "unit").replace(/\s+/g, "_")}-${new Date().toISOString().slice(0, 10)}.xlsx`,
      );
      toast.success("Excel exported");
    } catch (e: any) {
      toast.error(e.message);
    } finally {
      setBusy(false);
    }
  };

  const handleExcelImportPick = () => excelFileRef.current?.click();
  const handleExcelImportFile = async (
    e: React.ChangeEvent<HTMLInputElement>,
  ) => {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file || !user) return;
    if (
      !confirm(
        "Import from this Excel file? Rows are matched by ID and existing values will be overwritten.",
      )
    )
      return;
    setBusy(true);
    try {
      const sheets = await readWorkbook(file);
      const payload = {
        units: sheets["Units"] || [],
        buyers: sheets["Buyers"] || [],
        users: sheets["Users"] || [],
        carton_entries: sheets["Carton Entries"] || [],
        carton_rows: sheets["Carton Rows"] || [],
      };
      // Strip helper columns
      payload.units = payload.units.map((r: any) => {
        const {
          unit,
          status,
          perms,
          active,
          online,
          total_pcs,
          buyer,
          ...rest
        } = r;
        return rest;
      });
      payload.buyers = payload.buyers.map((r: any) => {
        const { unit, ...rest } = r;
        return rest;
      });
      payload.users = payload.users.map((r: any) => {
        const { unit, perms, active, online, ...rest } = r;
        return rest;
      });
      payload.carton_entries = payload.carton_entries.map((r: any) => {
        const { buyer, ...rest } = r;
        return rest;
      });
      payload.carton_rows = payload.carton_rows.map((r: any) => {
        const { total_pcs, ...rest } = r;
        return rest;
      });
      const summary = await importAll(user.id, payload);
      toast.success(
        `Imported: ${Object.entries(summary || {})
          .map(([k, v]) => `${k}=${v}`)
          .join(", ")}`,
      );
      await load();
    } catch (e: any) {
      toast.error(e.message || "Excel import failed");
    } finally {
      setBusy(false);
    }
  };

  const handleDownloadTemplate = async () => {
    setBusy(true);
    try {
      const blob = await buildWorkbook([
        {
          name: "Users",
          title:
            "Users Template — fill rows below (leave ID blank for new users)",
          columns: [
            { header: "Access ID", key: "access_id", width: 16 },
            { header: "Name", key: "name", width: 24 },
            { header: "Role", key: "role", width: 18 },
            { header: "Unit", key: "unit", width: 20 },
            { header: "Phone", key: "phone", width: 16 },
            { header: "Active", key: "active", width: 10 },
            { header: "Perms", key: "perms", width: 40 },
            { header: "ID", key: "id", width: 40 },
          ],
          rows: [
            {
              access_id: "01700000000",
              name: "Example User",
              role: "store_user",
              unit: "Unit A",
              phone: "01700000000",
              active: "Yes",
              perms: "Add Entry, Edit, Print",
              id: "",
            },
          ],
        },
        {
          name: "Buyers",
          title: "Buyers Template — Name and Unit are required",
          columns: [
            { header: "Name", key: "name", width: 28 },
            { header: "Unit", key: "unit", width: 24 },
            { header: "ID", key: "id", width: 40 },
            { header: "Unit ID", key: "unit_id", width: 40 },
          ],
          rows: [
            { name: "Example Buyer", unit: "Unit A", id: "", unit_id: "" },
          ],
        },
        {
          name: "Location Breakdown",
          title: "Buyer Location Breakdown — one row per location entry",
          columns: [
            { header: "Date", key: "date", width: 14 },
            { header: "Buyer", key: "buyer", width: 24 },
            { header: "PO No", key: "po_no", width: 16 },
            { header: "Style", key: "style", width: 18 },
            { header: "Location", key: "location", width: 20 },
            { header: "Rack", key: "rack", width: 14 },
            { header: "Cartons", key: "cartons", width: 12 },
            { header: "Pcs / Ctn", key: "pcs_per_ctn", width: 12 },
            { header: "Total Pcs", key: "total_pcs", width: 14 },
            { header: "Remarks", key: "remarks", width: 24 },
          ],
          rows: [
            {
              date: new Date().toISOString().slice(0, 10),
              buyer: "Example Buyer",
              po_no: "PO-1001",
              style: "ST-01",
              location: "A-Zone",
              rack: "R-01",
              cartons: 10,
              pcs_per_ctn: 24,
              total_pcs: 240,
              remarks: "",
            },
          ],
        },
      ]);
      downloadBlob(blob, `mnr-warehouse-template.xlsx`);
      toast.success("Template downloaded");
    } catch (e: any) {
      toast.error(e.message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="min-h-screen bg-background">
      <AppHeader
        title="Super Admin Dashboard"
        subtitle="Manage the warehouse system"
        backTo="/"
      />
      <main className="w-full p-4 transition-all duration-300">
        <div className="transition-all duration-300">
          <Tabs value={tab} onValueChange={setTab}>
            <TabsList className="transition-all duration-300">
              <TabsTrigger
                value="units"
                className="transition-colors duration-200 hover:bg-muted"
              >
                Units
              </TabsTrigger>
              <TabsTrigger
                value="users"
                className="transition-colors duration-200 hover:bg-muted"
              >
                Users
              </TabsTrigger>
              <TabsTrigger
                value="recycle"
                className="transition-colors duration-200 hover:bg-muted"
              >
                Recycle Bin
              </TabsTrigger>
              <TabsTrigger
                value="data"
                className="transition-colors duration-200 hover:bg-muted"
              >
                Data Management
              </TabsTrigger>
            </TabsList>

            <TabsContent
              value="data"
              className="mt-4 transition-all duration-300"
            >
              <div className="rounded-xl border-2 border-primary/30 bg-card p-4 md:p-6 shadow-sm space-y-5">
                <div>
                  <h3 className="text-lg font-semibold">Data Management</h3>
                  <p className="text-sm text-muted-foreground">
                    Export or import warehouse data as Excel or JSON. Use the
                    filters to limit the export by unit and date range.
                  </p>
                </div>

                <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
                  <div className="space-y-1">
                    <label className="text-xs font-medium text-muted-foreground">
                      Unit scope
                    </label>
                    <Select value={excelUnitId} onValueChange={setExcelUnitId}>
                      <SelectTrigger>
                        <SelectValue placeholder="Scope" />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="all">All Units</SelectItem>
                        {units
                          .filter((u) => !u.is_deleted)
                          .map((u) => (
                            <SelectItem key={u.id} value={u.id}>
                              {u.name}
                            </SelectItem>
                          ))}
                      </SelectContent>
                    </Select>
                  </div>
                  <div className="space-y-1">
                    <label className="text-xs font-medium text-muted-foreground">
                      Date from
                    </label>
                    <Input
                      type="date"
                      value={dateFrom}
                      onChange={(e) => setDateFrom(e.target.value)}
                    />
                  </div>
                  <div className="space-y-1">
                    <label className="text-xs font-medium text-muted-foreground">
                      Date to
                    </label>
                    <Input
                      type="date"
                      value={dateTo}
                      onChange={(e) => setDateTo(e.target.value)}
                    />
                  </div>
                  <div className="flex items-end">
                    <Button
                      variant="ghost"
                      className="gap-1"
                      onClick={() => {
                        setDateFrom("");
                        setDateTo("");
                        setExcelUnitId("all");
                      }}
                    >
                      <X className="w-4 h-4" /> Clear filters
                    </Button>
                  </div>
                </div>

                <div className="grid gap-4 md:grid-cols-2">
                  <div className="rounded-lg border border-border p-4 space-y-3">
                    <p className="text-sm font-semibold">Excel</p>
                    <div className="flex flex-wrap gap-2">
                      <Button
                        variant="outline"
                        onClick={handleExcelExport}
                        disabled={busy}
                        className="gap-1"
                      >
                        <FileSpreadsheet className="w-4 h-4" /> Excel Export
                      </Button>
                      <Button
                        variant="outline"
                        onClick={handleDownloadTemplate}
                        disabled={busy}
                        className="gap-1"
                      >
                        <FileSpreadsheet className="w-4 h-4" /> Template
                      </Button>
                      {isSuperAdmin(user) && (
                        <>
                          <Button
                            variant="outline"
                            onClick={handleExcelImportPick}
                            disabled={busy}
                            className="gap-1"
                          >
                            <Upload className="w-4 h-4" /> Excel Import
                          </Button>
                          <input
                            ref={excelFileRef}
                            type="file"
                            accept=".xlsx,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
                            className="hidden"
                            onChange={handleExcelImportFile}
                          />
                        </>
                      )}
                    </div>
                  </div>
                  <div className="rounded-lg border border-border p-4 space-y-3">
                    <p className="text-sm font-semibold">JSON Backup</p>
                    <div className="flex flex-wrap gap-2">
                      <Button
                        variant="outline"
                        onClick={handleExport}
                        disabled={busy}
                        className="gap-1"
                      >
                        <Download className="w-4 h-4" /> JSON Backup
                      </Button>
                      {isSuperAdmin(user) && (
                        <>
                          <Button
                            variant="outline"
                            onClick={handleImportPick}
                            disabled={busy}
                            className="gap-1"
                          >
                            <Upload className="w-4 h-4" /> JSON Import
                          </Button>
                          <input
                            ref={fileRef}
                            type="file"
                            accept="application/json,.json"
                            className="hidden"
                            onChange={handleImportFile}
                          />
                        </>
                      )}
                    </div>
                  </div>
                </div>

                <div className="rounded-lg border-2 border-destructive/40 bg-destructive/[0.04] p-4 space-y-3">
                  <div>
                    <p className="text-sm font-semibold text-destructive">
                      Delete by date filter
                    </p>
                    <p className="text-xs text-muted-foreground">
                      Moves all carton entries in the selected unit scope and
                      date range to the Recycle Bin.
                    </p>
                  </div>
                  <Button
                    variant="outline"
                    onClick={handleDeleteFiltered}
                    disabled={busy || (!dateFrom && !dateTo)}
                    className="gap-1 border-destructive/40 bg-destructive/10 text-destructive hover:bg-destructive/20"
                  >
                    <Trash2 className="w-4 h-4" /> Delete filtered data
                  </Button>
                </div>
                {delDialog}
              </div>

            </TabsContent>

            <TabsContent
              value="units"
              className="mt-4 transition-all duration-300"
            >
              <UnitsTab
                units={units.filter((u) => !u.is_deleted)}
                onReload={load}
              />
            </TabsContent>
            <TabsContent
              value="users"
              className="mt-4 transition-all duration-300"
            >
              <UsersTab
                users={users.filter(
                  (u) =>
                    !u.is_deleted &&
                    (excelUnitId === "all" ||
                      u.unit_id === excelUnitId ||
                      ["super_admin", "admin", "management"].includes(u.role)),
                )}
                units={units.filter((u) => !u.is_deleted)}
                onReload={load}
                canManage={isSuperAdmin(user)}
                onSelfChange={refresh}
                currentUserId={user!.id}
                onlineIds={onlineIds}
              />
            </TabsContent>
            <TabsContent
              value="recycle"
              className="mt-4 transition-all duration-300"
            >
              <RecycleBin
                units={units}
                deletedUnits={units.filter((u) => u.is_deleted)}
                deletedUsers={users.filter((u) => u.is_deleted)}
                deletedBuyers={deletedBuyers}
                deletedEntries={deletedEntries}
                allBuyers={allBuyers}
                buyerNames={buyerNames}
                onReload={load}
                canPurge={isSuperAdmin(user)}
              />
            </TabsContent>
          </Tabs>
        </div>
      </main>
    </div>
  );
}

/* ---------- Units ---------- */
function UnitsTab({
  units,
  onReload,
}: {
  units: Unit[];
  onReload: () => void;
}) {
  const { user } = useAuth();
  const [open, setOpen] = useState(false);
  const [editing, setEditing] = useState<Unit | null>(null);
  const [name, setName] = useState("");
  const [location, setLocation] = useState("");
  const [q, setQ] = useState("");
  const [selected, setSelected] = useState<Set<string>>(new Set());

  const filtered = useMemo(() => {
    const term = q.trim().toLowerCase();
    if (!term) return units;
    return units.filter((u) =>
      `${u.name} ${u.location || ""}`.toLowerCase().includes(term),
    );
  }, [units, q]);

  const allChecked =
    filtered.length > 0 && filtered.every((u) => selected.has(u.id));
  const toggleAll = () =>
    setSelected(allChecked ? new Set() : new Set(filtered.map((u) => u.id)));
  const toggleOne = (id: string) =>
    setSelected((prev) => {
      const next = new Set(prev);
      next.has(id) ? next.delete(id) : next.add(id);
      return next;
    });

  const openNew = () => {
    setEditing(null);
    setName("");
    setLocation("");
    setOpen(true);
  };
  const openEdit = (u: Unit) => {
    setEditing(u);
    setName(u.name);
    setLocation(u.location || "");
    setOpen(true);
  };

  const save = async () => {
    if (!user || !name.trim()) return;
    try {
      if (editing) {
        await adminOperation({
          action: "update",
          table: "units",
          data: {
            id: editing.id,
            updates: { name: name.trim(), location: location || null },
          },
          userId: user.id,
        });
        toast.success("Unit updated");
      } else {
        await adminOperation({
          action: "insert",
          table: "units",
          data: { name: name.trim(), location: location || null },
          userId: user.id,
        });
        toast.success("Unit added");
      }
      setOpen(false);
      onReload();
    } catch (e: any) {
      toast.error(e.message);
    }
  };
  const { confirm: confirmDelete, dialog: confirmDeleteDialog } =
    useConfirmDelete();

  const remove = async (id: string) => {
    if (!user) return;
    const target = units.find((u) => u.id === id);
    if (
      !(await confirmDelete({
        title: "Remove this unit / office?",
        description:
          "All buyers and carton entries under it stay linked and will be hidden until you restore.",
        target: target?.name,
        confirmLabel: "Move to bin",
        note: "Recoverable from Recycle Bin.",
      }))
    )
      return;
    try {
      await adminOperation({
        action: "soft-delete",
        table: "units",
        data: { id },
        userId: user.id,
      });
      toast.success("Removed");
      onReload();
    } catch (e: any) {
      toast.error(e.message);
    }
  };
  const removeMany = async (scope: "selected" | "filtered") => {
    if (!user) return;
    const ids =
      scope === "selected" ? Array.from(selected) : filtered.map((u) => u.id);
    if (!ids.length) return;
    if (
      !(await confirmDelete({
        title: `Remove ${ids.length} unit / office record(s)?`,
        description:
          "All selected units and offices will be moved to the recycle bin.",
        target: `${ids.length} unit(s)`,
        confirmLabel: "Move to bin",
        note: "Recoverable from Recycle Bin.",
      }))
    )
      return;
    try {
      await bulkOperation({
        action: "bulk-soft-delete",
        table: "units",
        ids,
        userId: user.id,
      });
      toast.success(`${ids.length} unit(s) removed`);
      setSelected(new Set());
      onReload();
    } catch (e: any) {
      toast.error(e.message);
    }
  };

  return (
    <div className="w-full">
      <div className="flex flex-wrap items-center gap-2 mb-3">
        <div className="relative flex-1 min-w-[200px]">
          <Search className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground" />
          <Input
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder="Filter units by name or location"
            className="pl-9 pr-8"
          />
          {q && (
            <button
              onClick={() => setQ("")}
              className="absolute right-2 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground"
              aria-label="Clear filter"
            >
              <X className="w-4 h-4" />
            </button>
          )}
        </div>
        <Button
          onClick={openNew}
          className="bg-primary hover:bg-primary/90 transition-all duration-200"
        >
          <Plus className="w-4 h-4 mr-1" /> Add Unit
        </Button>
      </div>

      <div className="flex flex-wrap items-center gap-3 mb-3 text-sm">
        <label className="flex items-center gap-2 cursor-pointer">
          <Checkbox checked={allChecked} onCheckedChange={toggleAll} />
          Select all ({filtered.length})
        </label>
        <span className="text-xs text-muted-foreground">
          {selected.size} selected
        </span>
        <div className="flex-1" />
        <Button
          variant="destructive"
          size="sm"
          disabled={selected.size === 0}
          onClick={() => removeMany("selected")}
          className="gap-1"
        >
          <Trash2 className="w-3.5 h-3.5" /> Delete selected
        </Button>
        <Button
          variant="destructive"
          size="sm"
          disabled={filtered.length === 0}
          onClick={() => removeMany("filtered")}
        >
          Delete all{q.trim() ? " (filtered)" : ""}
        </Button>
      </div>

      <div className="grid gap-3 md:grid-cols-2 lg:grid-cols-3">
        {filtered.map((u) => (
          <div
            key={u.id}
            className="card-surface p-4 flex items-start justify-between transition-all duration-300 hover:shadow-lg hover:border-primary/50 rounded-lg border"
          >
            <div className="flex items-start gap-3">
              <Checkbox
                checked={selected.has(u.id)}
                onCheckedChange={() => toggleOne(u.id)}
                className="mt-1"
              />
              <div>
                <h3 className="font-bold">{u.name}</h3>
                <p className="text-xs text-muted-foreground">
                  {u.location || "No location"}
                </p>
              </div>
            </div>
            <div className="flex gap-1">
              <button
                onClick={() => openEdit(u)}
                className="p-1.5 text-muted-foreground hover:text-primary transition-colors duration-200"
              >
                <Pencil className="w-4 h-4" />
              </button>
              <button
                onClick={() => remove(u.id)}
                className="p-1.5 text-muted-foreground hover:text-destructive transition-colors duration-200"
              >
                <Trash2 className="w-4 h-4" />
              </button>
            </div>
          </div>
        ))}
        {filtered.length === 0 && (
          <div className="card-surface p-8 text-center text-muted-foreground col-span-full">
            No units.
          </div>
        )}
      </div>

      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{editing ? "Edit" : "Add"} Office / Unit</DialogTitle>
          </DialogHeader>
          <div className="space-y-3">
            <div>
              <label className="text-xs tracking-wider text-muted-foreground mb-1 block">
                Name
              </label>
              <Input value={name} onChange={(e) => setName(e.target.value)} />
            </div>
            <div>
              <label className="text-xs tracking-wider text-muted-foreground mb-1 block">
                Location
              </label>
              <Input
                value={location}
                onChange={(e) => setLocation(e.target.value)}
              />
            </div>
          </div>
          <DialogFooter>
            <Button variant="ghost" onClick={() => setOpen(false)}>
              Cancel
            </Button>
            <Button onClick={save} className="bg-primary hover:bg-primary/90">
              {editing ? "Save" : "Add"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {confirmDeleteDialog}
    </div>

  );
}

/* ---------- Users ---------- */
interface BuyerLite {
  id: string;
  name: string;
  unit_id: string;
}

const formatLoginShort = (iso: string) =>
  new Date(iso).toLocaleString("en-GB", {
    day: "2-digit",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    hour12: true,
  });

const loginParts = (iso: string) => {
  const d = new Date(iso);
  return {
    date: d.toLocaleDateString("en-GB", {
      day: "2-digit",
      month: "long",
      year: "numeric",
    }),
    day: d.toLocaleDateString("en-GB", { weekday: "long" }),
    time: d.toLocaleTimeString("en-GB", {
      hour: "2-digit",
      minute: "2-digit",
      second: "2-digit",
      hour12: true,
    }),
  };
};

function UsersTab({
  users,
  units,
  onReload,
  canManage,
  onSelfChange,
  currentUserId,
  onlineIds,
}: {
  users: User[];
  units: Unit[];
  onReload: () => void;
  canManage: boolean;
  onSelfChange: () => void;
  currentUserId: string;
  onlineIds: Set<string>;
}) {
  const { user: authUser } = useAuth();
  const [open, setOpen] = useState(false);
  const [editing, setEditing] = useState<User | null>(null);
  const [buyers, setBuyers] = useState<BuyerLite[]>([]);
  const [userBuyers, setUserBuyers] = useState<Record<string, string[]>>({});

  const emptyForm = {
    access_id: "",
    name: "",
    role: "store_user",
    unit_id: null as string | null,
    phone: "",
    destination: "",
    is_active: true,
    perm_add: false,
    perm_add_buyer: false,
    perm_edit: false,
    perm_delete: false,
    perm_print: false,
    perm_excel: false,
    perm_delete_history: false,
    perm_clear_notifications: false,
    perm_issue: false,
    perm_undo_return: false,
    buyer_ids: [] as string[],
  };
  const [form, setForm] = useState(emptyForm);

  const loadBuyers = async () => {
    const lists = await fetchAdminLists().catch(() => null);
    const bs = lists?.buyers || [];
    const ubs = lists?.user_buyers || [];
    setBuyers((bs || []) as BuyerLite[]);
    const map: Record<string, string[]> = {};
    (ubs || []).forEach((r: any) => {
      (map[r.user_id] ||= []).push(r.buyer_id);
    });
    setUserBuyers(map);
  };
  useEffect(() => {
    loadBuyers();
  }, []);

  const openNew = () => {
    setEditing(null);
    setForm(emptyForm);
    setOpen(true);
  };
  const openEdit = (u: User) => {
    setEditing(u);
    setForm({
      access_id: u.access_id,
      name: u.name,
      role: u.role,
      unit_id: u.unit_id,
      phone: u.phone || "",
      destination: u.destination || "",
      is_active: u.is_active,
      perm_add: u.perm_add,
      perm_add_buyer: u.perm_add_buyer,
      perm_edit: u.perm_edit,
      perm_delete: u.perm_delete,
      perm_print: u.perm_print,
      perm_excel: u.perm_excel,
      perm_delete_history: u.perm_delete_history,
      perm_clear_notifications: u.perm_clear_notifications,
      perm_issue: u.perm_issue,
      perm_undo_return: u.perm_undo_return,
      buyer_ids: userBuyers[u.id] || [],
    });
    setOpen(true);
  };

  const save = async () => {
    if (!authUser) return;
    if (!form.access_id.trim() || !form.name.trim())
      return toast.error("Access ID and Name required");
    if (form.role === "store_user") {
      if (!form.unit_id)
        return toast.error("Select a unit/office for store user");
      if (form.buyer_ids.length === 0)
        return toast.error("Assign at least one buyer to the store user");
    }
    try {
      if (editing) {
        await adminOperation({
          action: "update",
          table: "users",
          data: { id: editing.id, updates: form },
          userId: authUser.id,
        });
        toast.success("User updated");
        if (editing.id === currentUserId) onSelfChange();
      } else {
        await adminOperation({
          action: "insert",
          table: "users",
          data: form,
          userId: authUser.id,
        });
        toast.success("User added");
      }
      setOpen(false);
      onReload();
      loadBuyers();
    } catch (e: any) {
      toast.error(e.message);
    }
  };
  const remove = async (id: string) => {
    if (!authUser || !confirm("Move this user to recycle bin?")) return;
    try {
      await adminOperation({
        action: "soft-delete",
        table: "users",
        data: { id },
        userId: authUser.id,
      });
      toast.success("Removed");
      onReload();
    } catch (e: any) {
      toast.error(e.message);
    }
  };

  const roleNeedsUnit =
    form.role === "store_manager" || form.role === "store_user";
  const roleNeedsBuyers = form.role === "store_user";
  const unitBuyers = form.unit_id
    ? buyers.filter((b) => b.unit_id === form.unit_id)
    : [];

  const toggleBuyer = (bid: string) => {
    setForm((f) => ({
      ...f,
      buyer_ids: f.buyer_ids.includes(bid)
        ? f.buyer_ids.filter((x) => x !== bid)
        : [...f.buyer_ids, bid],
    }));
  };

  const [uq, setUq] = useState("");
  const [uRole, setURole] = useState("all");
  const [uUnit, setUUnit] = useState("all");
  const [infoUser, setInfoUser] = useState<User | null>(null);
  const [selectedUsers, setSelectedUsers] = useState<Set<string>>(new Set());

  const term = uq.trim().toLowerCase();

  const filteredUsers = users.filter((u) => {
    if (uRole !== "all" && u.role !== uRole) return false;
    if (uUnit !== "all" && (u.unit_id || "") !== uUnit) return false;
    if (!term) return true;
    return `${u.access_id} ${u.name} ${u.phone || ""} ${u.destination || ""}`
      .toLowerCase()
      .includes(term);
  });
  const deletable = filteredUsers.filter((u) => u.role !== "super_admin");
  const allChecked =
    deletable.length > 0 && deletable.every((u) => selectedUsers.has(u.id));
  const toggleAll = () =>
    setSelectedUsers(
      allChecked ? new Set() : new Set(deletable.map((u) => u.id)),
    );
  const toggleOne = (id: string) =>
    setSelectedUsers((prev) => {
      const next = new Set(prev);
      next.has(id) ? next.delete(id) : next.add(id);
      return next;
    });
  const removeMany = async (scope: "selected" | "filtered") => {
    if (!authUser) return;
    const ids: string[] =
      scope === "selected"
        ? Array.from(selectedUsers)
        : deletable.map((u) => u.id);
    if (!ids.length) return;
    if (!confirm(`Move ${ids.length} user(s) to recycle bin?`)) return;
    try {
      await bulkOperation({
        action: "bulk-soft-delete",
        table: "users",
        ids,
        userId: authUser.id,
      });
      toast.success(`${ids.length} user(s) removed`);
      setSelectedUsers(new Set());
      onReload();
    } catch (e: any) {
      toast.error(e.message);
    }
  };
  const clearFilters = () => {
    setUq("");
    setURole("all");
    setUUnit("all");
  };
  const hasFilters = !!uq.trim() || uRole !== "all" || uUnit !== "all";

  return (
    <div className="w-full">
      <div className="flex flex-wrap items-center gap-2 mb-3">
        <div className="relative flex-1 min-w-[200px]">
          <Search className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground" />
          <Input
            value={uq}
            onChange={(e) => setUq(e.target.value)}
            placeholder="Filter by access ID, name, phone"
            className="pl-9"
          />
        </div>
        <Select value={uRole} onValueChange={setURole}>
          <SelectTrigger className="w-[160px]">
            <SelectValue placeholder="Role" />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="all">All roles</SelectItem>
            <SelectItem value="super_admin">Super Admin</SelectItem>
            <SelectItem value="admin">Admin</SelectItem>
            <SelectItem value="management">Management</SelectItem>
            <SelectItem value="store_manager">Store Manager</SelectItem>
            <SelectItem value="store_user">Store User</SelectItem>
          </SelectContent>
        </Select>
        <Select value={uUnit} onValueChange={setUUnit}>
          <SelectTrigger className="w-[180px]">
            <SelectValue placeholder="Unit / Office" />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="all">All units</SelectItem>
            {units.map((x) => (
              <SelectItem key={x.id} value={x.id}>
                {x.name}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
        {hasFilters && (
          <Button
            variant="ghost"
            size="sm"
            onClick={clearFilters}
            className="gap-1"
          >
            <X className="w-4 h-4" /> Clear
          </Button>
        )}
        {canManage && (
          <Button
            onClick={openNew}
            className="bg-primary hover:bg-primary/90 transition-all duration-200"
          >
            <Plus className="w-4 h-4 mr-1" /> Add User
          </Button>
        )}
      </div>

      {canManage && (
        <div className="flex flex-wrap items-center gap-3 mb-3 text-sm">
          <label className="flex items-center gap-2 cursor-pointer">
            <Checkbox checked={allChecked} onCheckedChange={toggleAll} />
            Select all ({deletable.length})
          </label>
          <span className="text-xs text-muted-foreground">
            {selectedUsers.size} selected
          </span>
          <div className="flex-1" />
          <Button
            variant="destructive"
            size="sm"
            disabled={selectedUsers.size === 0}
            onClick={() => removeMany("selected")}
            className="gap-1"
          >
            <Trash2 className="w-3.5 h-3.5" /> Delete selected
          </Button>
          <Button
            variant="destructive"
            size="sm"
            disabled={deletable.length === 0}
            onClick={() => removeMany("filtered")}
          >
            Delete all{hasFilters ? " (filtered)" : ""}
          </Button>
        </div>
      )}

      <div className="rounded-xl border-2 border-primary/30 bg-card shadow-sm overflow-hidden transition-all duration-300 hover:shadow-lg">
        <div className="overflow-x-auto">
          <table className="w-full text-sm border-collapse">
            <thead>
              <tr className="text-left text-xs text-muted-foreground bg-muted/50 border-b-2 border-primary/30">
                {canManage && (
                  <th className="p-3 w-10 border-r border-primary/20"></th>
                )}
                <th className="p-3 border-r border-primary/20">Access ID</th>
                <th className="p-3 border-r border-primary/20">Name</th>
                <th className="p-3 border-r border-primary/20">Role</th>
                <th className="p-3 border-r border-primary/20">Unit</th>
                <th className="p-3 border-r border-primary/20">Buyers</th>
                <th className="p-3 border-r border-primary/20">Status</th>
                <th className="p-3 border-r border-primary/20">Last Login</th>
                <th className="p-3 border-r border-primary/20">Active</th>
                <th className="p-3 border-r border-primary/20">Permissions</th>
                <th className="p-3"></th>
              </tr>
            </thead>
            <tbody>
              {filteredUsers.map((u) => {
                const uBuyers = userBuyers[u.id] || [];
                const uBuyerNames = uBuyers
                  .map((bid) => buyers.find((b) => b.id === bid)?.name)
                  .filter(Boolean);
                const online = onlineIds.has(u.id);
                const userPerms = PERMS.filter((p) => (u as any)[p.key]).map(
                  (p) => p.label,
                );
                return (
                  <tr
                    key={u.id}
                    className="border-b border-primary/20 transition-colors duration-200 hover:bg-primary/5"
                  >
                    {canManage && (
                      <td className="p-3 border-r border-primary/20">
                        {u.role !== "super_admin" && (
                          <Checkbox
                            checked={selectedUsers.has(u.id)}
                            onCheckedChange={() => toggleOne(u.id)}
                          />
                        )}
                      </td>
                    )}
                    <td className="p-3 border-r border-primary/20 font-mono">
                      {u.access_id}
                    </td>
                    <td className="p-3 border-r border-primary/20">
                      <button
                        onClick={() => setInfoUser(u)}
                        className="text-left hover:text-primary hover:underline"
                      >
                        {u.name}
                      </button>
                    </td>
                    <td className="p-3 border-r border-primary/20">
                      <span className="px-2 py-0.5 rounded-full bg-muted text-xs">
                        {u.role}
                      </span>
                    </td>
                    <td className="p-3 border-r border-primary/20">
                      {units.find((x) => x.id === u.unit_id)?.name || "—"}
                    </td>
                    <td className="p-3 border-r border-primary/20 text-xs">
                      {uBuyerNames.length ? uBuyerNames.join(", ") : "—"}
                    </td>
                    <td className="p-3 border-r border-primary/20">
                      <span
                        className={`inline-flex items-center gap-1.5 text-xs ${online ? "text-emerald-500" : "text-muted-foreground"}`}
                      >
                        <span
                          className={`w-2 h-2 rounded-full ${online ? "bg-emerald-500 animate-pulse" : "bg-muted-foreground/40"}`}
                        />
                        {online ? "Online" : "Offline"}
                      </span>
                    </td>
                    <td className="p-3 border-r border-primary/20 text-xs">
                      <button
                        onClick={() => setInfoUser(u)}
                        className="text-left hover:text-primary hover:underline"
                      >
                        {u.last_login_at
                          ? formatLoginShort(u.last_login_at)
                          : "Never"}
                      </button>
                    </td>
                    <td className="p-3 border-r border-primary/20">
                      {u.is_active ? (
                        <span className="text-emerald-500 font-medium">
                          Yes
                        </span>
                      ) : (
                        <span className="text-muted-foreground">No</span>
                      )}
                    </td>
                    <td className="p-3 border-r border-primary/20">
                      <div className="flex flex-wrap gap-1 max-w-[220px]">
                        {userPerms.length === 0 && (
                          <span className="text-xs text-muted-foreground">
                            —
                          </span>
                        )}
                        {userPerms.map((label) => (
                          <span
                            key={label}
                            className="inline-flex items-center px-2 py-0.5 rounded-md border border-primary/30 bg-primary/10 text-[10px] text-primary whitespace-nowrap"
                          >
                            {label}
                          </span>
                        ))}
                      </div>
                    </td>
                    <td className="p-3 text-right">
                      {canManage && (
                        <div className="flex justify-end gap-1">
                          <button
                            onClick={() => openEdit(u)}
                            className="p-1.5 text-muted-foreground hover:text-primary"
                          >
                            <Pencil className="w-4 h-4" />
                          </button>
                          {u.role !== "super_admin" && (
                            <button
                              onClick={() => remove(u.id)}
                              className="p-1.5 text-muted-foreground hover:text-destructive"
                            >
                              <Trash2 className="w-4 h-4" />
                            </button>
                          )}
                        </div>
                      )}
                    </td>
                  </tr>
                );
              })}
              {filteredUsers.length === 0 && (
                <tr>
                  <td
                    colSpan={canManage ? 11 : 10}
                    className="p-8 text-center text-muted-foreground"
                  >
                    No users.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>

      <Dialog open={!!infoUser} onOpenChange={(o) => !o && setInfoUser(null)}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle>Login Details — {infoUser?.name}</DialogTitle>
          </DialogHeader>
          {infoUser && (
            <div className="space-y-3 text-sm">
              <div className="flex items-center justify-between gap-3">
                <span className="text-muted-foreground">Access ID</span>
                <span className="font-mono">{infoUser.access_id}</span>
              </div>
              <div className="flex items-center justify-between gap-3">
                <span className="text-muted-foreground">Status</span>
                <span
                  className={
                    onlineIds.has(infoUser.id)
                      ? "text-emerald-500"
                      : "text-muted-foreground"
                  }
                >
                  {onlineIds.has(infoUser.id) ? "Online now" : "Offline"}
                </span>
              </div>
              {infoUser.last_login_at ? (
                <>
                  <div className="flex items-center justify-between gap-3">
                    <span className="text-muted-foreground">
                      Last login time
                    </span>
                    <span>{loginParts(infoUser.last_login_at).time}</span>
                  </div>
                  <div className="flex items-center justify-between gap-3">
                    <span className="text-muted-foreground">Date</span>
                    <span>{loginParts(infoUser.last_login_at).date}</span>
                  </div>
                  <div className="flex items-center justify-between gap-3">
                    <span className="text-muted-foreground">Day</span>
                    <span>{loginParts(infoUser.last_login_at).day}</span>
                  </div>
                  <div className="flex items-center justify-between gap-3">
                    <span className="text-muted-foreground">Browser</span>
                    <span>{infoUser.last_login_browser || "—"}</span>
                  </div>
                  <div className="flex items-center justify-between gap-3">
                    <span className="text-muted-foreground">Device</span>
                    <span>{infoUser.last_login_device || "—"}</span>
                  </div>
                  <div className="flex items-center justify-between gap-3">
                    <span className="text-muted-foreground">
                      Operating system
                    </span>
                    <span>{infoUser.last_login_os || "—"}</span>
                  </div>
                </>
              ) : (
                <p className="text-muted-foreground">
                  This user has not signed in yet.
                </p>
              )}
            </div>
          )}
          <DialogFooter>
            <Button variant="ghost" onClick={() => setInfoUser(null)}>
              Close
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="max-w-2xl max-h-[90vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle>{editing ? "Edit" : "Add"} User</DialogTitle>
          </DialogHeader>
          <div className="grid grid-cols-2 gap-3">
            <F label="Access ID">
              <Input
                value={form.access_id}
                onChange={(e) =>
                  setForm({ ...form, access_id: e.target.value })
                }
              />
            </F>
            <F label="Name">
              <Input
                value={form.name}
                onChange={(e) => setForm({ ...form, name: e.target.value })}
              />
            </F>
            <F label="Role">
              <Select
                value={form.role}
                onValueChange={(v) =>
                  setForm({
                    ...form,
                    role: v,
                    buyer_ids: v === "store_user" ? form.buyer_ids : [],
                  })
                }
              >
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="store_user">Store User</SelectItem>
                  <SelectItem value="store_manager">Store Manager</SelectItem>
                  <SelectItem value="management">Management</SelectItem>
                  <SelectItem value="admin">Admin</SelectItem>
                  <SelectItem value="super_admin">Super Admin</SelectItem>
                </SelectContent>
              </Select>
            </F>
            <F label="Unit / Office">
              <Select
                value={form.unit_id || "none"}
                onValueChange={(v) =>
                  setForm({
                    ...form,
                    unit_id: v === "none" ? null : v,
                    buyer_ids: [],
                  })
                }
                disabled={!roleNeedsUnit && form.role !== "store_manager"}
              >
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="none">— None —</SelectItem>
                  {units.map((u) => (
                    <SelectItem key={u.id} value={u.id}>
                      {u.name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </F>
            <F label="Phone">
              <Input
                value={form.phone}
                onChange={(e) => setForm({ ...form, phone: e.target.value })}
              />
            </F>
            <F label="Designation">
              <Input
                value={form.destination}
                onChange={(e) =>
                  setForm({ ...form, destination: e.target.value })
                }
                placeholder="e.g. Store Incharge"
              />
            </F>
          </div>

          {roleNeedsBuyers && (
            <div className="mt-3">
              <label className="text-xs tracking-wider text-muted-foreground mb-2 block">
                Assigned Buyers {form.unit_id ? "" : "(select a unit first)"}
              </label>
              {form.unit_id ? (
                unitBuyers.length === 0 ? (
                  <p className="text-xs text-muted-foreground p-3 rounded-md bg-muted/50">
                    No buyers in this unit yet.
                  </p>
                ) : (
                  <div className="grid grid-cols-2 gap-2 max-h-40 overflow-y-auto p-2 rounded-md border border-border">
                    {unitBuyers.map((b) => (
                      <label
                        key={b.id}
                        className="flex items-center gap-2 text-sm px-2 py-1.5 rounded hover:bg-muted cursor-pointer"
                      >
                        <Checkbox
                          checked={form.buyer_ids.includes(b.id)}
                          onCheckedChange={() => toggleBuyer(b.id)}
                        />
                        {b.name}
                      </label>
                    ))}
                  </div>
                )
              ) : null}
            </div>
          )}

          <div className="mt-3">
            <label className="text-xs tracking-wider text-muted-foreground mb-2 block">
              Permissions
            </label>
            <div className="grid grid-cols-1 gap-2">
              {PERMS.map((p) => (
                <label
                  key={p.key}
                  className="flex items-center gap-2 text-sm px-3 py-2 rounded-md hover:bg-muted cursor-pointer"
                >
                  <Checkbox
                    checked={form[p.key] as boolean}
                    onCheckedChange={(v) => setForm({ ...form, [p.key]: !!v })}
                  />
                  {p.label}
                </label>
              ))}
              <label className="flex items-center gap-2 text-sm px-3 py-2 rounded-md hover:bg-muted cursor-pointer">
                <Checkbox
                  checked={form.is_active}
                  onCheckedChange={(v) => setForm({ ...form, is_active: !!v })}
                />{" "}
                Account active
              </label>
            </div>
          </div>
          <DialogFooter>
            <Button variant="ghost" onClick={() => setOpen(false)}>
              Cancel
            </Button>
            <Button onClick={save} className="bg-primary hover:bg-primary/90">
              {editing ? "Save" : "Add User"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}

function F({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div>
      <label className="text-xs tracking-wider text-muted-foreground mb-1 block">
        {label}
      </label>
      {children}
    </div>
  );
}

/* ---------- Recycle Bin ---------- */
type BinTable = "units" | "users" | "buyers" | "carton_entries";

interface BinItem {
  id: string;
  label: string;
  sub: string;
  unit_id?: string | null;
  buyer_id?: string | null;
  entry_type?: string | null;
  raw: any;
}

function RecycleBin({
  units,
  deletedUnits,
  deletedUsers,
  deletedBuyers,
  deletedEntries,
  allBuyers,
  buyerNames,
  onReload,
  canPurge,
}: {
  units: Unit[];
  deletedUnits: Unit[];
  deletedUsers: User[];
  deletedBuyers: DeletedBuyer[];
  deletedEntries: DeletedEntry[];
  allBuyers: { id: string; name: string; unit_id: string }[];
  buyerNames: Record<string, string>;
  onReload: () => void;
  canPurge: boolean;
}) {
  const { user } = useAuth();

  const [section, setSection] = useState<BinTable>("carton_entries");
  const [q, setQ] = useState("");
  const [unitFilter, setUnitFilter] = useState<string>("all");
  const [buyerFilter, setBuyerFilter] = useState<string>("all");
  const [typeFilter, setTypeFilter] = useState<string>("all");
  const [selected, setSelected] = useState<Set<string>>(new Set());

  useEffect(() => {
    setSelected(new Set());
  }, [section]);

  const unitOptions = units;
  const buyerOptions = useMemo(() => {
    if (unitFilter === "all") return allBuyers;
    return allBuyers.filter((b) => b.unit_id === unitFilter);
  }, [allBuyers, unitFilter]);

  const items: BinItem[] = useMemo(() => {
    if (section === "units") {
      return deletedUnits.map((u) => ({
        id: u.id,
        label: u.name,
        sub: u.location || "No location",
        raw: u,
      }));
    }
    if (section === "users") {
      return deletedUsers.map((u) => ({
        id: u.id,
        label: u.name,
        sub: `${u.access_id} · ${u.role}`,
        unit_id: u.unit_id,
        raw: u,
      }));
    }
    if (section === "buyers") {
      return deletedBuyers.map((b) => ({
        id: b.id,
        label: b.name,
        sub: units.find((u) => u.id === b.unit_id)?.name || "—",
        unit_id: b.unit_id,
        raw: b,
      }));
    }
    return deletedEntries.map((e) => {
      const buyerName = buyerNames[e.buyer_id || ""] || "Unknown buyer";
      const displayType = e.entry_type
        ? e.entry_type.charAt(0).toUpperCase() + e.entry_type.slice(1)
        : "Entry";
      const buyer = allBuyers.find((b) => b.id === e.buyer_id);
      return {
        id: e.id,
        label: e.si_no ? `SI ${e.si_no}` : displayType,
        sub: `${displayType} · ${buyerName}${e.entry_date ? ` · ${e.entry_date}` : ""}`,
        buyer_id: e.buyer_id,
        unit_id: buyer?.unit_id,
        entry_type: e.entry_type,
        raw: e,
      };
    });
  }, [
    section,
    deletedUnits,
    deletedUsers,
    deletedBuyers,
    deletedEntries,
    units,
    allBuyers,
    buyerNames,
  ]);

  const filtered = useMemo(() => {
    const needle = q.trim().toLowerCase();
    return items.filter((it) => {
      if (
        needle &&
        !(
          it.label.toLowerCase().includes(needle) ||
          it.sub.toLowerCase().includes(needle)
        )
      )
        return false;
      if (
        (section === "users" ||
          section === "buyers" ||
          section === "carton_entries") &&
        unitFilter !== "all" &&
        it.unit_id !== unitFilter
      )
        return false;
      if (
        section === "carton_entries" &&
        buyerFilter !== "all" &&
        it.buyer_id !== buyerFilter
      )
        return false;
      if (
        section === "carton_entries" &&
        typeFilter !== "all" &&
        it.entry_type !== typeFilter
      )
        return false;
      return true;
    });
  }, [items, q, unitFilter, buyerFilter, typeFilter, section]);

  const allChecked =
    filtered.length > 0 && filtered.every((it) => selected.has(it.id));
  const toggleAll = () => {
    if (allChecked) setSelected(new Set());
    else setSelected(new Set(filtered.map((it) => it.id)));
  };
  const toggleOne = (id: string) => {
    setSelected((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const clearFilters = () => {
    setQ("");
    setUnitFilter("all");
    setBuyerFilter("all");
    setTypeFilter("all");
  };

  const runBulk = async (
    action: "bulk-restore" | "bulk-purge",
    scope: "selected" | "filtered",
  ) => {
    if (!user) return;
    const ids =
      scope === "selected" ? Array.from(selected) : filtered.map((it) => it.id);
    if (!ids.length) return toast.error("Nothing to process");
    const label = action === "bulk-restore" ? "restore" : "permanently delete";
    if (
      !confirm(
        `Are you sure you want to ${label} ${ids.length} item(s)? This cannot be undone.`,
      )
    )
      return;
    try {
      await bulkOperation({ action, table: section, ids, userId: user.id });
      toast.success(
        `${action === "bulk-restore" ? "Restored" : "Deleted"} ${ids.length} item(s)`,
      );
      setSelected(new Set());
      onReload();
    } catch (e: any) {
      toast.error(e.message);
    }
  };

  const single = async (action: "restore" | "purge", id: string) => {
    if (!user) return;
    if (
      action === "purge" &&
      !confirm("Permanently delete? This removes it everywhere.")
    )
      return;
    try {
      await adminOperation({
        action,
        table: section,
        data: { id },
        userId: user.id,
      });
      toast.success(action === "restore" ? "Restored" : "Deleted permanently");
      setSelected((prev) => {
        const n = new Set(prev);
        n.delete(id);
        return n;
      });
      onReload();
    } catch (e: any) {
      toast.error(e.message);
    }
  };

  const sections: { key: BinTable; label: string; count: number }[] = [
    { key: "carton_entries", label: "Entries", count: deletedEntries.length },
    { key: "buyers", label: "Buyers", count: deletedBuyers.length },
    { key: "units", label: "Units", count: deletedUnits.length },
    { key: "users", label: "Users", count: deletedUsers.length },
  ];

  const filtersActive =
    q !== "" ||
    unitFilter !== "all" ||
    buyerFilter !== "all" ||
    typeFilter !== "all";

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap gap-2">
        {sections.map((s) => (
          <button
            key={s.key}
            onClick={() => setSection(s.key)}
            className={`px-3 py-1.5 rounded-full text-sm border transition-colors ${section === s.key ? "bg-primary text-primary-foreground border-primary" : "border-border hover:bg-muted"}`}
          >
            {s.label}{" "}
            <span className="ml-1 text-xs opacity-70">({s.count})</span>
          </button>
        ))}
      </div>

      <div className="card-surface p-3 rounded-lg border flex flex-wrap gap-2 items-center">
        <div className="relative flex-1 min-w-[180px]">
          <Search className="w-4 h-4 absolute left-2 top-1/2 -translate-y-1/2 text-muted-foreground" />
          <Input
            placeholder="Search..."
            value={q}
            onChange={(e) => setQ(e.target.value)}
            className="pl-8"
          />
        </div>

        {(section === "users" ||
          section === "buyers" ||
          section === "carton_entries") && (
          <Select
            value={unitFilter}
            onValueChange={(v) => {
              setUnitFilter(v);
              setBuyerFilter("all");
            }}
          >
            <SelectTrigger className="w-[160px]">
              <SelectValue placeholder="Unit" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">All units</SelectItem>
              {unitOptions.map((u) => (
                <SelectItem key={u.id} value={u.id}>
                  {u.name}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        )}

        {section === "carton_entries" && (
          <>
            <Select value={buyerFilter} onValueChange={setBuyerFilter}>
              <SelectTrigger className="w-[160px]">
                <SelectValue placeholder="Buyer" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">All buyers</SelectItem>
                {buyerOptions.map((b) => (
                  <SelectItem key={b.id} value={b.id}>
                    {b.name}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            <Select value={typeFilter} onValueChange={setTypeFilter}>
              <SelectTrigger className="w-[140px]">
                <SelectValue placeholder="Type" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">All types</SelectItem>
                <SelectItem value="recv">Recv</SelectItem>
                <SelectItem value="stock">Stock</SelectItem>
                <SelectItem value="ship">Ship</SelectItem>
                <SelectItem value="sample">Sample</SelectItem>
                <SelectItem value="inspection">Inspection</SelectItem>
              </SelectContent>
            </Select>
          </>
        )}

        {filtersActive && (
          <Button
            variant="ghost"
            size="sm"
            onClick={clearFilters}
            className="gap-1"
          >
            <X className="w-3.5 h-3.5" /> Clear
          </Button>
        )}
      </div>

      <div className="flex flex-wrap gap-2 items-center">
        <label className="flex items-center gap-2 text-sm px-3 py-2 rounded-md border cursor-pointer">
          <Checkbox checked={allChecked} onCheckedChange={toggleAll} />
          Select all ({filtered.length})
        </label>
        <div className="text-xs text-muted-foreground">
          {selected.size} selected
        </div>
        <div className="flex-1" />
        <Button
          variant="outline"
          size="sm"
          disabled={selected.size === 0}
          onClick={() => runBulk("bulk-restore", "selected")}
          className="gap-1"
        >
          <RotateCcw className="w-3.5 h-3.5" /> Restore selected
        </Button>
        {canPurge && (
          <Button
            variant="destructive"
            size="sm"
            disabled={selected.size === 0}
            onClick={() => runBulk("bulk-purge", "selected")}
            className="gap-1"
          >
            <Trash2 className="w-3.5 h-3.5" /> Delete selected
          </Button>
        )}
        <Button
          variant="outline"
          size="sm"
          disabled={filtered.length === 0}
          onClick={() => runBulk("bulk-restore", "filtered")}
        >
          Restore all{filtersActive ? " (filtered)" : ""}
        </Button>
        {canPurge && (
          <Button
            variant="destructive"
            size="sm"
            disabled={filtered.length === 0}
            onClick={() => runBulk("bulk-purge", "filtered")}
          >
            Delete all{filtersActive ? " (filtered)" : ""}
          </Button>
        )}
      </div>

      <div className="space-y-2">
        {filtered.length === 0 && (
          <div className="text-sm text-muted-foreground p-6 text-center card-surface rounded-lg border">
            Empty.
          </div>
        )}
        {filtered.map((it) => (
          <div
            key={it.id}
            className="card-surface p-3 flex items-center gap-3 rounded-lg border hover:border-primary/50 transition-colors"
          >
            <Checkbox
              checked={selected.has(it.id)}
              onCheckedChange={() => toggleOne(it.id)}
            />
            <div className="flex-1 min-w-0">
              <div className="font-medium truncate">{it.label}</div>
              <div className="text-xs text-muted-foreground truncate">
                {it.sub}
              </div>
            </div>
            <button
              onClick={() => single("restore", it.id)}
              className="p-1.5 text-muted-foreground hover:text-primary"
              title="Restore"
            >
              <RotateCcw className="w-4 h-4" />
            </button>
            {canPurge && (
              <button
                onClick={() => single("purge", it.id)}
                className="p-1.5 text-muted-foreground hover:text-destructive"
                title="Delete permanently"
              >
                <X className="w-4 h-4" />
              </button>
            )}
          </div>
        ))}
      </div>
    </div>
  );
}
