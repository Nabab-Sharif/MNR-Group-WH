import { useEffect, useState } from "react";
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
import { Button } from "@/components/ui/button";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  DropdownMenu,
  DropdownMenuTrigger,
  DropdownMenuContent,
  DropdownMenuItem,
} from "@/components/ui/dropdown-menu";
import {
  Plus,
  Trash2,
  Check,
  Edit,
  MoreVertical,
  FlaskConical,
  ShieldCheck,
  Truck,
  Package,
  X,
  AlertTriangle,
} from "lucide-react";
import { useAuth, isAdmin } from "@/contexts/AuthContext";
import {
  createEntryWithRows,
  updateEntryWithRows,
  fetchBuyerEntries,
} from "@/services/AdminService";
import { useAppDispatch, useAppSelector } from "@/store/hooks";
import { entriesSlice, rowsSlice } from "@/store/slices";
import { toast } from "sonner";
import { ConfirmDeleteDialog } from "@/components/ConfirmDeleteDialog";

interface Row {
  id: string;
  cartons: number;
  pcs_per_ctn: number;
  location: string;
  rack: string;
  remarks: string;
  done: boolean;
  createdAt?: string | null;
  updatedAt?: string | null;
}
interface EntryLike {
  id?: string;
  si_no?: string | null;
  entry_date?: string;
  challan?: string | null;
  po_no?: string | null;
  style?: string | null;
  entry_type?: string;
  remarks?: string | null;
  carton_rows?: {
    id?: string;
    cartons: number;
    pcs_per_ctn: number;
    location: string | null;
    rack: string | null;
    remarks: string | null;
    created_at?: string | null;
    updated_at?: string | null;
  }[];
}

interface Props {
  open: boolean;
  onOpenChange: (v: boolean) => void;
  buyerId: string;
  entryType: string;
  editing: EntryLike | null;
  onSaved: () => void;
  onViewHistory?: () => void;
  historyCount?: number;
  showHeaderFields?: boolean;
}

const createRowId = () =>
  typeof crypto !== "undefined" && "randomUUID" in crypto
    ? crypto.randomUUID()
    : `row-${Date.now()}-${Math.random().toString(36).slice(2)}`;
const emptyRow = (): Row => ({
  id: createRowId(),
  cartons: 0,
  pcs_per_ctn: 0,
  location: "",
  rack: "",
  remarks: "",
  done: false,
  createdAt: new Date().toISOString(),
  updatedAt: new Date().toISOString(),
});
const formatRowTimestamp = (value?: string | null) => {
  if (!value) return null;
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return null;
  return new Intl.DateTimeFormat("en", {
    year: "numeric",
    month: "short",
    day: "numeric",
    hour: "numeric",
    minute: "2-digit",
    weekday: "short",
  }).format(date);
};
const getRowDateKey = (value?: string | null) => {
  if (!value) return "";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "";
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;
};
const todayStr = () => new Date().toISOString().slice(0, 10);

interface StockLocationOption {
  label: string;
  cartons: number;
  pcs_per_ctn: number;
  totalPcs: number;
  availableCartons: number;
  availablePcs: number;
  po_no?: string;
  style?: string;
}


const getAvailabilityForLocation = (
  locationValue: string,
  editing: EntryLike | null,
  stockLocationOptions: StockLocationOption[],
) => {
  const sourceRow = stockLocationOptions.find(
    (row) => row.label === locationValue,
  );
  if (sourceRow) {
    return {
      availableCartons: sourceRow.availableCartons,
      availablePcsPerCtn: sourceRow.pcs_per_ctn,
      availableTotalPcs: sourceRow.availablePcs,
    };
  }

  if (!editing?.carton_rows || !locationValue?.trim())
    return { availableCartons: 0, availablePcsPerCtn: 0, availableTotalPcs: 0 };
  const sourceEntryRow = editing.carton_rows.find(
    (row, idx) => (row.location || `Unit-${idx + 1}`) === locationValue,
  );
  if (!sourceEntryRow)
    return { availableCartons: 0, availablePcsPerCtn: 0, availableTotalPcs: 0 };
  const availableCartons = Number(sourceEntryRow.cartons || 0);
  const availablePcsPerCtn = Number(sourceEntryRow.pcs_per_ctn || 0);
  const availableTotalPcs = availableCartons * availablePcsPerCtn;
  return { availableCartons, availablePcsPerCtn, availableTotalPcs };
};

const checkRowAvailability = (
  row: Row,
  locationValue: string,
  editing: EntryLike | null,
  stockLocationOptions: StockLocationOption[],
) => {
  const availability = getAvailabilityForLocation(
    locationValue,
    editing,
    stockLocationOptions,
  );
  if (!availability) return { valid: true as const };

  const requestedCartons = Number(row.cartons || 0);
  const requestedPcsPerCtn = Number(row.pcs_per_ctn || 0);
  const requestedTotalPcs = requestedCartons * requestedPcsPerCtn;

  if (
    availability.availableCartons <= 0 ||
    availability.availableTotalPcs <= 0
  ) {
    return {
      valid: false as const,
      message: `No stock available for ${locationValue}. Current available stock is 0 CTN / 0 pcs.`,
    };
  }

  if (
    requestedCartons > availability.availableCartons ||
    requestedTotalPcs > availability.availableTotalPcs
  ) {
    return {
      valid: false as const,
      message: `Not enough stock available for ${locationValue}. Available: ${availability.availableCartons} CTN / ${availability.availableTotalPcs.toLocaleString()} pcs.`,
    };
  }

  return { valid: true as const };
};

const buildRowLocationOptions = (
  editing: EntryLike | null,
  stockLocationOptions: StockLocationOption[],
  rowIndex: number,
) => {
  const sourceRow = editing?.carton_rows?.[rowIndex];
  if (sourceRow) {
    const label = sourceRow.location || `Unit-${rowIndex + 1}`;
    return [
      {
        label,
        cartons: sourceRow.cartons || 0,
        pcs_per_ctn: sourceRow.pcs_per_ctn || 0,
        totalPcs: (sourceRow.cartons || 0) * (sourceRow.pcs_per_ctn || 0),
        availableCartons: sourceRow.cartons || 0,
        availablePcs: (sourceRow.cartons || 0) * (sourceRow.pcs_per_ctn || 0),
        po_no: editing?.po_no || "",
        style: editing?.style || "",
      },

    ];
  }

  return stockLocationOptions;
};

export default function CartonEntryModal({
  open,
  onOpenChange,
  buyerId,
  entryType,
  editing,
  onSaved,
  onViewHistory,
  historyCount = 0,
  showHeaderFields = true,
}: Props) {
  const { user } = useAuth();
  const dispatch = useAppDispatch();
  const rowsById = useAppSelector((s) => s.carton_rows.byId);
  const entriesById = useAppSelector((s) => s.carton_entries.byId);
  const buyersById = useAppSelector((s) => s.buyers.byId);
  const [siNo, setSiNo] = useState("");
  const [date, setDate] = useState(todayStr());
  const [challan, setChallan] = useState("");
  const [po, setPo] = useState("");
  const [style, setStyle] = useState("");
  const [rows, setRows] = useState<Row[]>([emptyRow()]);
  const [saving, setSaving] = useState(false);
  const [deleteIdx, setDeleteIdx] = useState<number | null>(null);
  const [addEntryTab, setAddEntryTab] = useState("add-carton");
  const [detailsSearch, setDetailsSearch] = useState("");
  const [detailsFilterDate, setDetailsFilterDate] = useState("");

  // Issue-form fields
  const [destination, setDestination] = useState("");
  const [receiver, setReceiver] = useState("");
  const [dept, setDept] = useState("");
  const [unitOffice, setUnitOffice] = useState("");
  const [destPort, setDestPort] = useState("");
  const [truckNo, setTruckNo] = useState("");
  const [lockNo, setLockNo] = useState("");
  const [exportBy, setExportBy] = useState("");
  const [arDesh, setArDesh] = useState("");

  const [driverName, setDriverName] = useState("");
  const [driverPhone, setDriverPhone] = useState("");
  const [remarksText, setRemarksText] = useState("");

  const [phone, setPhone] = useState("");
  const [issuedAt, setIssuedAt] = useState(() =>
    new Date().toISOString().slice(0, 16),
  );
  const [issueStats, setIssueStats] = useState({
    sample: { cartons: 0, pcs: 0 },
    inspection: { cartons: 0, pcs: 0 },
    ship: { cartons: 0, pcs: 0 },
  });
  const [stockLocationOptions, setStockLocationOptions] = useState<
    StockLocationOption[]
  >([]);
  // Previously typed values per issue-form field, used for input suggestions.
  const [fieldSuggestions, setFieldSuggestions] = useState<
    Record<string, string[]>
  >({});
  const isIssueEntry = ["sample", "inspection", "ship"].includes(entryType);

  const canDeleteRow = isAdmin(user) || !!user?.perm_delete;

  const totalSelectedCtn = rows.reduce((s, r) => s + (r.cartons || 0), 0);
  const totalSelectedPcs = rows.reduce(
    (s, r) => s + (r.cartons || 0) * (r.pcs_per_ctn || 0),
    0,
  );
  const filteredDetailsRows = rows.filter((r) => {
    if (!r.done) return false;
    if (detailsFilterDate) {
      const rowDate = getRowDateKey(r.updatedAt || r.createdAt);
      if (rowDate !== detailsFilterDate) return false;
    }
    const query = detailsSearch.trim().toLowerCase();
    if (!query) return true;
    const haystack = [
      r.location,
      r.rack,
      r.remarks,
      r.cartons?.toString(),
      r.pcs_per_ctn?.toString(),
      ((r.cartons || 0) * (r.pcs_per_ctn || 0)).toString(),
    ]
      .join(" ")
      .toLowerCase();
    return haystack.includes(query);
  });

  useEffect(() => {
    if (!open) {
      setStockLocationOptions([]);
      return;
    }

    const loadStockLocations = async () => {
      if (!isIssueEntry || editing?.id) {
        setStockLocationOptions([]);
        return;
      }
      try {
        const snapshot = await fetchBuyerEntries(buyerId);
        const data = ((snapshot?.entries || []) as any[]).filter((e: any) =>
          ["recv", "stock", "sample", "inspection", "ship"].includes(
            e.entry_type,
          ),
        );

        const locationTotals = new Map<
          string,
          {
            cartons: number;
            pcs: number;
            pcsPerCtn: number;
            poNos: Set<string>;
            styles: Set<string>;
          }
        >();
        (data || []).forEach((entry: any) => {
          const rows = (entry.carton_rows || []) as any[];
          const isStockEntry = ["recv", "stock"].includes(entry.entry_type);
          rows.forEach((row: any) => {
            const label = (row.location || "").trim() || "Unspecified";
            const cartons = Number(row.cartons || 0);
            const pcsPerCtn = Number(row.pcs_per_ctn || 0);
            const totalPcs = cartons * pcsPerCtn;
            const current = locationTotals.get(label) || {
              cartons: 0,
              pcs: 0,
              pcsPerCtn: 0,
              poNos: new Set<string>(),
              styles: new Set<string>(),
            };
            if (isStockEntry) {
              current.cartons += cartons;
              current.pcs += totalPcs;
              current.pcsPerCtn = pcsPerCtn || current.pcsPerCtn;
              if ((entry.po_no || "").trim())
                current.poNos.add(String(entry.po_no).trim());
              if ((entry.style || "").trim())
                current.styles.add(String(entry.style).trim());
            } else {
              current.cartons -= cartons;
              current.pcs -= totalPcs;
              current.pcsPerCtn = pcsPerCtn || current.pcsPerCtn;
            }
            locationTotals.set(label, current);
          });
        });

        const options = Array.from(locationTotals.entries())
          .map(([label, value]) => ({
            label,
            cartons: Math.max(0, value.cartons),
            pcs_per_ctn: value.pcsPerCtn || 0,
            totalPcs: Math.max(0, value.pcs),
            availableCartons: Math.max(0, value.cartons),
            availablePcs: Math.max(0, value.pcs),
            po_no: Array.from(value.poNos).join(", "),
            style: Array.from(value.styles).join(", "),
          }))
          .sort((a, b) => a.label.localeCompare(b.label));
        setStockLocationOptions(options);

      } catch (e) {
        console.error("Failed to load stock locations:", e);
        setStockLocationOptions([]);
      }
    };

    void loadStockLocations();
  }, [buyerId, editing?.id, entryType, isIssueEntry, open]);

  // Collect suggestions for the issue-form text fields from earlier issues of
  // this buyer so the user can pick instead of retyping.
  useEffect(() => {
    if (!open || !isIssueEntry) {
      setFieldSuggestions({});
      return;
    }
    (async () => {
      try {
        const snapshot = await fetchBuyerEntries(buyerId);
        const entries = ((snapshot?.entries || []) as any[]).filter((e: any) =>
          ["sample", "inspection", "ship"].includes(e.entry_type),
        );
        const acc: Record<string, Set<string>> = {};
        entries.forEach((e: any) => {
          if (!e.remarks) return;
          let meta: Record<string, unknown>;
          try {
            meta = JSON.parse(e.remarks);
          } catch {
            return;
          }
          Object.entries(meta || {}).forEach(([key, raw]) => {
            if (["issued_at", "status", "returned_at", "note"].includes(key))
              return;
            const val = String(raw ?? "").trim();
            if (!val) return;
            (acc[key] ||= new Set<string>()).add(val);
          });
        });
        const next: Record<string, string[]> = {};
        Object.entries(acc).forEach(([key, set]) => {
          next[key] = Array.from(set).sort((a, b) => a.localeCompare(b));
        });
        setFieldSuggestions(next);
      } catch {
        setFieldSuggestions({});
      }
    })();
  }, [buyerId, entryType, isIssueEntry, open]);



  useEffect(() => {
    if (editing) {
      setSiNo(editing.si_no || "");
      setDate(editing.entry_date || todayStr());
      setChallan(editing.challan || "");
      setPo(editing.po_no || "");
      setStyle(editing.style || "");
      // For a NEW issue (copied parent recv entry has no id): start with a single blank row
      // so the user must manually pick location from the dropdown.
      if (isIssueEntry && !editing.id) {
        setRows([emptyRow()]);
      } else {
        setRows(
          (editing.carton_rows || []).map((r) => ({
            id: (r as any).id || createRowId(),
            cartons: r.cartons,
            pcs_per_ctn: r.pcs_per_ctn,
            location: r.location || "",
            rack: r.rack || "",
            remarks: r.remarks || "",
            done:
              (r.cartons || 0) > 0 &&
              (r.pcs_per_ctn || 0) > 0 &&
              !!(r.location || "").trim(),
            createdAt: r.created_at || null,
            updatedAt: r.updated_at || r.created_at || null,
          })) || [emptyRow()],
        );
      }
      let meta: Record<string, string> | null = null;
      if (editing.remarks && editing.id) {
        try {
          meta = JSON.parse(editing.remarks);
        } catch {
          meta = null;
        }
      }
      setDestination(meta?.destination || "");
      setReceiver(meta?.receiver || "");
      setDept(meta?.dept || "");
      setUnitOffice(meta?.unit_office || "");
      setDestPort(meta?.destination_port || "");

      setTruckNo(meta?.truck_no || "");
      setLockNo(meta?.lock_no || "");
      setExportBy(meta?.export_by || "");
      setArDesh(meta?.ar_desh || "");
      setDriverName(meta?.driver_name || "");
      setDriverPhone(meta?.driver_phone || "");
      setRemarksText(
        meta?.note || (meta ? "" : editing.id ? editing.remarks || "" : ""),
      );
      setPhone(meta?.phone || "");
      setIssuedAt(
        meta?.issued_at
          ? meta.issued_at.slice(0, 16)
          : new Date().toISOString().slice(0, 16),
      );
      loadIssueStats(editing.id);
    } else {
      setSiNo("");
      setDate(todayStr());
      setChallan("");
      setPo("");
      setStyle("");
      setRows([emptyRow()]);
      setDestination("");
      setReceiver("");
      setDept("");
      setUnitOffice("");
      setDestPort("");
      setTruckNo("");
      setDriverName("");
      setDriverPhone("");
      setLockNo("");
      setExportBy("");
      setArDesh("");

      setRemarksText("");
      setPhone("");
      setIssuedAt(new Date().toISOString().slice(0, 16));

      setIssueStats({
        sample: { cartons: 0, pcs: 0 },
        inspection: { cartons: 0, pcs: 0 },
        ship: { cartons: 0, pcs: 0 },
      });
      if (open && !isIssueEntry) {
        (async () => {
          try {
            const snapshot = await fetchBuyerEntries(buyerId);
            const data = ((snapshot?.entries || []) as any[]).filter(
              (r: any) => r.si_no != null,
            );
            const maxN = (data || []).reduce((m, r: any) => {
              const n = parseInt(String(r.si_no).replace(/\D/g, ""), 10);
              return isNaN(n) ? m : Math.max(m, n);
            }, 0);
            setSiNo(String(maxN + 1));
          } catch {
            /* ignore */
          }
        })();
      }
    }
  }, [editing, open]);

  const loadIssueStats = async (entryId?: string) => {
    if (!entryId) return;
    try {
      // Load all issues (sample, inspection, ship) for this buyer from the same date/style
      const snapshot = await fetchBuyerEntries(buyerId);
      const allEntries = (snapshot?.entries || []) as any[];
      const currentEntry = allEntries.find((e: any) => e.id === entryId);
      if (!currentEntry) return;

      const data = allEntries.filter(
        (e: any) =>
          ["sample", "inspection", "ship"].includes(e.entry_type) &&
          e.entry_date === currentEntry.entry_date,
      );

      const stats = {
        sample: { cartons: 0, pcs: 0 },
        inspection: { cartons: 0, pcs: 0 },
        ship: { cartons: 0, pcs: 0 },
      };
      (data || []).forEach((e: any) => {
        const key = e.entry_type as keyof typeof stats;
        if (key in stats && e.carton_rows) {
          const cartons = (e.carton_rows as any[]).reduce(
            (s, r) => s + (r.cartons || 0),
            0,
          );
          const pcs = (e.carton_rows as any[]).reduce(
            (s, r) => s + (r.cartons || 0) * (r.pcs_per_ctn || 0),
            0,
          );
          stats[key].cartons += cartons;
          stats[key].pcs += pcs;
        }
      });
      setIssueStats(stats);
    } catch (e) {
      console.error("Failed to load issue stats:", e);
      setIssueStats({
        sample: { cartons: 0, pcs: 0 },
        inspection: { cartons: 0, pcs: 0 },
        ship: { cartons: 0, pcs: 0 },
      });
    }
  };

  const updateRow = (i: number, patch: Partial<Row>) => {
    setRows((prev) =>
      prev.map((r, idx) => {
        if (idx !== i) return r;
        const nextRow = { ...r, ...patch, updatedAt: new Date().toISOString() };
        const locationForCheck = patch.location ?? r.location;
        if (locationForCheck && isIssueEntry) {
          const availability = getAvailabilityForLocation(
            locationForCheck,
            editing,
            stockLocationOptions,
          );
          // Pcs per carton is fixed by the stock location — always auto-fill it.
          if (availability.availablePcsPerCtn > 0) {
            nextRow.pcs_per_ctn = availability.availablePcsPerCtn;
          }
          // Cartons can never exceed what is available at that location.
          if (availability.availableCartons > 0) {
            nextRow.cartons = Math.min(
              Math.max(0, nextRow.cartons || 0),
              availability.availableCartons,
            );
          }
        }
        if (locationForCheck && isIssueEntry && !editing?.id) {
          const validation = checkRowAvailability(
            nextRow,
            locationForCheck,
            editing,
            stockLocationOptions,
          );
          if (!validation.valid) {
            toast.error(validation.message);
            return r;
          }
        }
        return nextRow;
      }),
    );
  };

  // Auto-select the first location that still has stock available for issue forms.
  useEffect(() => {
    if (!open || !isIssueEntry) return;
    const options = editing?.id ? [] : stockLocationOptions;
    if (!options.length) return;
    const first = options.find((o) => o.availableCartons > 0);
    if (!first) return;
    setRows((prev) =>
      prev.map((r) =>
        (r.location || "").trim()
          ? r
          : {
              ...r,
              location: first.label,
              pcs_per_ctn: first.pcs_per_ctn || r.pcs_per_ctn,
            },
      ),
    );
  }, [open, isIssueEntry, stockLocationOptions, editing?.id]);


  const resetIssueForm = () => {
    setRows([emptyRow()]);
    setDestination("");
    setReceiver("");
    setDept("");
    setUnitOffice("");
    setDestPort("");
    setTruckNo("");
    setLockNo("");
    setExportBy("");
    setArDesh("");
    setDriverName("");
    setDriverPhone("");
    setRemarksText("");
    setPhone("");
    setIssuedAt(new Date().toISOString().slice(0, 16));
  };


  const toggleRowDone = (i: number) => {
    setRows((prev) => {
      const r = prev[i];
      if (!r.done) {
        // Validate before marking done
        if (!r.cartons || r.cartons <= 0) {
          toast.error(`Row ${i + 1}: Enter Qty (CTN)`);
          return prev;
        }
        if (!r.pcs_per_ctn || r.pcs_per_ctn <= 0) {
          toast.error(`Row ${i + 1}: Enter Pcs per CTN`);
          return prev;
        }
        if (!r.location.trim()) {
          toast.error(`Row ${i + 1}: Location is required`);
          return prev;
        }

        const nextRows = prev.map((rr, idx) =>
          idx === i
            ? { ...rr, done: true, updatedAt: new Date().toISOString() }
            : rr,
        );
        setAddEntryTab("carton-details");
        void save(nextRows, { closeAfterSave: false });
        return nextRows;
      }
      return prev.map((rr, idx) =>
        idx === i
          ? { ...rr, done: !rr.done, updatedAt: new Date().toISOString() }
          : rr,
      );
    });
  };

  // Submit from the "Add Carton" tab: mark the filled rows as done so they show
  // up in the Carton Details tab instead of disappearing after save.
  const submitAddCarton = () => {
    const filled = rows.filter(
      (r) => r.cartons > 0 || r.pcs_per_ctn > 0 || r.location.trim(),
    );
    if (filled.length === 0) {
      toast.error("Add at least one carton row");
      return;
    }
    for (let i = 0; i < filled.length; i++) {
      const r = filled[i];
      if (!r.cartons || r.cartons <= 0) {
        toast.error(`Row ${i + 1}: Enter Qty (CTN)`);
        return;
      }
      if (!r.pcs_per_ctn || r.pcs_per_ctn <= 0) {
        toast.error(`Row ${i + 1}: Enter Pcs per CTN`);
        return;
      }
      if (!r.location.trim()) {
        toast.error(`Row ${i + 1}: Location is required`);
        return;
      }
    }
    const nextRows = rows.map((r) =>
      filled.includes(r)
        ? { ...r, done: true, updatedAt: r.updatedAt || new Date().toISOString() }
        : r,
    );
    setRows(nextRows);
    setAddEntryTab("carton-details");
    void save(nextRows, { closeAfterSave: false, moveToDetails: true });
  };

  const handleEditRow = (i: number) => {
    setRows((prev) =>
      prev.map((rr, idx) => (idx === i ? { ...rr, done: false } : rr)),
    );
    setAddEntryTab("add-carton");
  };


  const confirmDeleteRow = () => {
    if (deleteIdx === null) return;
    setRows((p) => p.filter((_, idx) => idx !== deleteIdx));
    setDeleteIdx(null);
  };

  const save = async (
    rowsToSave: Row[] = rows,
    options?: { closeAfterSave?: boolean; moveToDetails?: boolean },
  ) => {
    if (!user) return;
    if (entryType === "sample" || entryType === "inspection" || entryType === "ship") {
      const requiredFields: [string, string][] =
        entryType === "sample"
          ? [
              ["Destination", destination],
              ["Receiver Name", receiver],
              ["Receiver Phone", phone],
              ["Department", dept],
              ["Unit / Office", unitOffice],
              ["Issued At", issuedAt],
            ]
          : entryType === "inspection"
            ? [
                ["Destination", destination],
                ["Receiver", receiver],
                ["Receiver Phone", phone],
                ["Dept", dept],
                ["Issued At", issuedAt],
              ]
            : [
                ["Destination Port", destPort],
                ["Truck Number", truckNo],
                ["Driver Name", driverName],
                ["Driver Phone", driverPhone],
              ];
      if (showHeaderFields) {
        requiredFields.push(["PO No", po], ["Style", style]);
      }
      const missing = requiredFields
        .filter(([, v]) => !String(v || "").trim())
        .map(([l]) => l);
      if (missing.length)
        return toast.error(`Required: ${missing.join(", ")}`);
    }
    if (!rowsToSave.length || rowsToSave.every((r) => !r.cartons))
      return toast.error("Add at least one carton row");

    // Block duplicate PO No OR duplicate Style — only for brand new stock entries.
    // Adding cartons to an existing entry (edit mode) must never trigger this alert.
    if (!isIssueEntry && !editing?.id && (po.trim() || style.trim())) {
      const norm = (v?: string | null) => (v || "").trim().toLowerCase();
      const isCandidate = (e: any) =>
        e &&
        e.id !== editing?.id &&
        e.buyer_id === buyerId &&
        !e.is_deleted &&
        (e.entry_type === "recv" || e.entry_type === "stock");
      const poDupe = (e: any) =>
        isCandidate(e) && !!po.trim() && norm(e.po_no) === norm(po);
      const styleDupe = (e: any) =>
        isCandidate(e) && !!style.trim() && norm(e.style) === norm(style);
      const matches = (e: any) => poDupe(e) || styleDupe(e);

      const local = Object.values(entriesById as Record<string, any>);
      let dupe: any = local.find(matches);

      // Local cache can be incomplete — always confirm against the server too
      if (!dupe) {
        try {
          const snapshot = await fetchBuyerEntries(buyerId);
          const data = ((snapshot?.entries || []) as any[]).filter((e: any) =>
            ["recv", "stock"].includes(e.entry_type),
          );
          dupe = (data || []).find(matches);
        } catch {}
      }

      if (dupe) {
        const reasons: string[] = [];
        if (poDupe(dupe)) reasons.push(`PO No "${po}"`);
        if (styleDupe(dupe)) reasons.push(`Style "${style}"`);
        return toast.error(
          `Already entry — ${reasons.join(" & ")} already exists for this buyer`,
        );
      }
    }


    setSaving(true);


    try {
      // Verify buyer belongs to the same unit for non-admin users to prevent cross-unit entries.
      // Use the local cache first so saving is instant; only hit the network as a fallback.
      let buyer: { unit_id?: string | null; is_deleted?: boolean } | null =
        (buyersById as Record<string, any>)[buyerId] || null;
      if (!buyer) {
        const snapshot = await fetchBuyerEntries(buyerId).catch(() => null);
        buyer = (snapshot?.buyer as any) || null;
      }
      if (!buyer || buyer.is_deleted)
        throw new Error("Selected buyer not found");
      if (!isAdmin(user) && user.unit_id && buyer.unit_id !== user.unit_id) {
        throw new Error(
          "You are not allowed to add entries for buyers outside your unit",
        );
      }

      let issueMeta: Record<string, string> | null = null;
      if (isIssueEntry) {
        const issuedIso = issuedAt
          ? new Date(issuedAt).toISOString()
          : new Date().toISOString();
        // Preserve return status when editing an issued entry
        let existingMeta: Record<string, string> = {};
        if (editing?.remarks) {
          try {
            existingMeta = JSON.parse(editing.remarks);
          } catch {}
        }
        const preserved: Record<string, string> = {};
        if (existingMeta.status) preserved.status = existingMeta.status;
        if (existingMeta.returned_at)
          preserved.returned_at = existingMeta.returned_at;
        if (entryType === "sample")
          issueMeta = {
            destination,
            receiver,
            dept,
            unit_office: unitOffice,
            phone,
            issued_at: issuedIso,
            note: remarksText,
            ...preserved,
          };
        else if (entryType === "inspection")
          issueMeta = {
            destination,
            receiver,
            dept,
            phone,
            issued_at: issuedIso,
            note: remarksText,
            ...preserved,
          };
        else if (entryType === "ship")
          issueMeta = {
            destination_port: destPort,
            truck_no: truckNo,
            lock_no: lockNo,
            export_by: exportBy,
            ar_desh: arDesh,
            driver_name: driverName,
            driver_phone: driverPhone,
            issued_at: issuedIso,
            note: remarksText,
            ...preserved,
          };
      }
      const entry = {
        buyer_id: buyerId,
        entry_type: entryType,
        si_no: siNo || null,
        entry_date: date,
        challan: challan || null,
        po_no: po || null,
        style: style || null,
        remarks: issueMeta ? JSON.stringify(issueMeta) : remarksText || null,
      };

      for (const [index, row] of rowsToSave.entries()) {
        if (!row.location?.trim()) continue;
        if (isIssueEntry && !editing?.id) {
          const validation = checkRowAvailability(
            row,
            row.location,
            editing,
            stockLocationOptions,
          );
          if (!validation.valid) {
            toast.error(`${validation.message} (Row ${index + 1})`);
            return;
          }
        }
      }

      const existingRowIds = new Set(
        (editing?.carton_rows || []).map((r: any) => r?.id).filter(Boolean),
      );
      const cleanRows = rowsToSave.map((r) => ({
        ...(r.id && existingRowIds.has(r.id) ? { id: r.id } : {}),
        cartons: Number(r.cartons) || 0,
        pcs_per_ctn: Number(r.pcs_per_ctn) || 0,
        location: r.location || null,
        rack: r.rack || null,
        remarks: r.remarks || null,
      }));
      let result: { entry: any; rows: any[] };
      if (editing?.id) {
        result = await updateEntryWithRows({
          entryId: editing.id,
          entry,
          rows: cleanRows,
          userId: user.id,
        });
      } else {
        result = await createEntryWithRows({
          entry,
          rows: cleanRows,
          userId: user.id,
        });
      }
      // Optimistically update Redux so the UI reflects the change instantly
      if (result?.entry) {
        dispatch(entriesSlice.actions.upsertOne(result.entry));
        const entryId = result.entry.id;
        // Remove any stale rows for this entry (server just replaced them)
        Object.values(rowsById).forEach((r: any) => {
          if (r.entry_id === entryId)
            dispatch(rowsSlice.actions.removeOne(r.id));
        });
      }
      if (Array.isArray(result?.rows) && result.rows.length) {
        dispatch(rowsSlice.actions.upsertMany(result.rows));
      }
      toast.success(
        editing ? "Entry updated successfully" : "Entry uploaded successfully",
        {
          description: [
            po ? `PO: ${po}` : null,
            style ? `Style: ${style}` : null,
            `${cleanRows.reduce((s, r) => s + (r.cartons || 0), 0)} CTN / ${cleanRows
              .reduce((s, r) => s + (r.cartons || 0) * (r.pcs_per_ctn || 0), 0)
              .toLocaleString()} PCS saved`,
          ]
            .filter(Boolean)
            .join("  ·  "),
          duration: 4000,
          classNames: {
            toast:
              "!rounded-2xl !border !border-emerald-500/40 !bg-card !text-card-foreground !shadow-[var(--shadow-card)] !p-4 !gap-3 !border-l-4 !border-l-emerald-500",
            title: "!text-sm !font-semibold !text-foreground",
            description: "!text-xs !text-muted-foreground",
            icon: "!text-emerald-500",
          },
        },
      );

      if (isIssueEntry) {
        // Clear the issue form inputs and jump to the history tab
        resetIssueForm();
        onSaved();
        if (onViewHistory) onViewHistory();
      } else if (options?.closeAfterSave !== false) {
        onSaved();
      } else {
        // Stay open: clear the input fields and jump to the details/history tab
        setRows((prev) => {
          const doneRows = prev.filter((r) => r.done);
          return [...doneRows, emptyRow()];
        });
        setAddEntryTab("carton-details");
      }

    } catch (e: any) {
      toast.error(e.message);
    } finally {
      setSaving(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="w-full max-w-3xl max-h-[90vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            {isIssueEntry && entryType === "sample" && (
              <FlaskConical className="w-5 h-5 text-violet-500" />
            )}
            {isIssueEntry && entryType === "inspection" && (
              <ShieldCheck className="w-5 h-5 text-amber-500" />
            )}
            {isIssueEntry && entryType === "ship" && (
              <Truck className="w-5 h-5 text-sky-500" />
            )}
            {isIssueEntry
              ? `Issue ${entryType.charAt(0).toUpperCase() + entryType.slice(1)}`
              : "Add Entry"}{" "}
            {editing ? `— ${editing.si_no || "Entry"}` : ""}
          </DialogTitle>
        </DialogHeader>

        {isIssueEntry && onViewHistory && (
          <div className="flex items-center gap-1 border-b border-border/60 -mt-2 mb-2">
            <button
              type="button"
              className="px-2 sm:px-4 py-2 text-xs sm:text-sm font-semibold border-b-2 border-primary text-primary"
            >
              New {entryType.charAt(0).toUpperCase() + entryType.slice(1)}
            </button>
            <button
              type="button"
              onClick={onViewHistory}
              className="px-4 py-2 text-sm font-semibold border-b-2 border-transparent text-muted-foreground hover:text-foreground"
            >
              {entryType.charAt(0).toUpperCase() + entryType.slice(1)} History
              {historyCount > 0 && (
                <span className="ml-2 inline-flex items-center justify-center min-w-[20px] h-5 px-1.5 rounded-full bg-muted text-xs font-bold">
                  {historyCount}
                </span>
              )}
            </button>
          </div>
        )}

        {isIssueEntry ? (
          <div className="space-y-4">
            {entryType === "sample" && (
              <>
                <Field
                  label="Destination"
                  required
                  value={destination}
                  onChange={setDestination}
                  suggestions={fieldSuggestions.destination}
                />
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <Field
                    label="Receiver Name"
                    required
                    value={receiver}
                    onChange={setReceiver}
                    suggestions={fieldSuggestions.receiver}
                  />
                  <Field
                    label="Receiver Phone"
                    required
                    value={phone}
                    onChange={setPhone}
                    suggestions={fieldSuggestions.phone}
                  />
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <Field
                    label="Department"
                    required
                    value={dept}
                    onChange={setDept}
                    suggestions={fieldSuggestions.dept}
                  />
                  <Field
                    label="Unit / Office"
                    required
                    value={unitOffice}
                    onChange={setUnitOffice}
                    suggestions={fieldSuggestions.unit_office}
                  />
                </div>
                <Field
                  label="Issued At"
                  required
                  type="datetime-local"
                  value={issuedAt}
                  onChange={setIssuedAt}
                />
              </>
            )}
            {entryType === "inspection" && (
              <>
                <Field
                  label="Destination (QC Room / Lab)"
                  required
                  value={destination}
                  onChange={setDestination}
                  suggestions={fieldSuggestions.destination}
                />
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <Field
                    label="Receiver"
                    required
                    value={receiver}
                    onChange={setReceiver}
                    suggestions={fieldSuggestions.receiver}
                  />
                  <Field
                    label="Receiver Phone"
                    required
                    value={phone}
                    onChange={setPhone}
                    suggestions={fieldSuggestions.phone}
                  />
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <Field
                    label="Dept"
                    required
                    value={dept}
                    onChange={setDept}
                    suggestions={fieldSuggestions.dept}
                  />
                  <Field
                    label="Issued At"
                    required
                    type="datetime-local"
                    value={issuedAt}
                    onChange={setIssuedAt}
                  />
                </div>
              </>
            )}

            {entryType === "ship" && (
              <>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <Field
                    label="Destination Port"
                    required
                    value={destPort}
                    onChange={setDestPort}
                    suggestions={fieldSuggestions.destination_port}
                  />
                  <Field
                    label="Truck Number"
                    required
                    value={truckNo}
                    onChange={setTruckNo}
                    suggestions={fieldSuggestions.truck_no}
                  />
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <Field
                    label="Export By"
                    value={exportBy}
                    onChange={setExportBy}
                    suggestions={fieldSuggestions.export_by}
                  />
                  <Field
                    label="AR / Desh"
                    value={arDesh}
                    onChange={setArDesh}
                    suggestions={fieldSuggestions.ar_desh}
                  />
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <Field
                    label="Driver Name"
                    required
                    value={driverName}
                    onChange={setDriverName}
                    suggestions={fieldSuggestions.driver_name}
                  />
                  <Field
                    label="Driver Phone"
                    required
                    value={driverPhone}
                    onChange={setDriverPhone}
                    suggestions={fieldSuggestions.driver_phone}
                  />

                </div>
              </>
            )}

            <div>
              <label className="text-xs tracking-wider text-muted-foreground mb-3 block font-semibold">
                Pick from locations
              </label>
              <div className="space-y-3">
                {rows.map((r, i) => {
                  const pcsPerCtn = r.pcs_per_ctn || 0;
                  const selectedPcs = (r.cartons || 0) * pcsPerCtn;
                  const rowAvail = getAvailabilityForLocation(
                    r.location || "",
                    editing,
                    stockLocationOptions,
                  );
                  const maxCartons = rowAvail.availableCartons || 0;

                  const borderColors = [
                    "border-l-violet-500",
                    "border-l-emerald-500",
                    "border-l-amber-500",
                    "border-l-sky-500",
                    "border-l-rose-500",
                    "border-l-primary",
                  ];
                  const borderColor = borderColors[i % borderColors.length];
                  return (
                    <div
                      key={r.id || i}
                      className="rounded-xl border border-primary/30 bg-card shadow-sm p-3 space-y-4"
                    >
                      <div className="rounded-xl border border-primary/10 bg-background p-3 space-y-3">
                        <div className="text-[10px] tracking-wider text-muted-foreground">
                          Location
                        </div>
                        <Select
                          value={r.location || ""}
                          onValueChange={(value) => {
                            updateRow(i, { location: value });
                          }}
                        >
                          <SelectTrigger className="w-full h-auto min-h-[2.5rem] rounded-lg border border-border/60 bg-background px-3 py-3 text-left text-sm leading-snug whitespace-normal break-words !line-clamp-none [&>span]:line-clamp-none focus:border-primary focus:outline-none focus:ring-2 focus:ring-primary/20">
                            <SelectValue placeholder="Select location">
                              {(() => {
                                const selectedOption = buildRowLocationOptions(
                                  editing,
                                  stockLocationOptions,
                                  i,
                                ).find((item) => item.label === r.location);
                                if (!selectedOption) return null;
                                return (
                                  <div className="space-y-1">
                                    <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
                                      <span className="font-semibold text-foreground">
                                        {selectedOption.label}
                                      </span>
                                      {selectedOption.po_no ? (
                                        <span className="rounded-md border border-primary/30 bg-primary/10 px-1.5 py-0.5 text-[10px] font-semibold text-primary">
                                          PO: {selectedOption.po_no}
                                        </span>
                                      ) : null}
                                      {selectedOption.style ? (
                                        <span className="rounded-md border border-secondary/30 bg-secondary/10 px-1.5 py-0.5 text-[10px] font-semibold text-secondary">
                                          Style: {selectedOption.style}
                                        </span>
                                      ) : null}
                                    </div>

                                    <div className="text-[11px] text-muted-foreground">
                                      Available CTN:{" "}
                                      {selectedOption.availableCartons},{" "}
                                      <span className="hidden sm:inline">
                                        Every Carton PCS
                                      </span>
                                      <span className="inline sm:hidden">
                                        PCS/CTN
                                      </span>
                                      : {selectedOption.pcs_per_ctn}
                                    </div>
                                    <div className="text-[11px] text-muted-foreground">
                                      Available PCS:{" "}
                                      {selectedOption.availablePcs.toLocaleString()}
                                    </div>
                                  </div>
                                );
                              })()}
                            </SelectValue>
                          </SelectTrigger>
                          <SelectContent className="max-h-72 w-full">
                            {buildRowLocationOptions(
                              editing,
                              stockLocationOptions,
                              i,
                            ).map((item, idx) => (
                              <SelectItem
                                key={`${item.label}-${idx}`}
                                value={item.label}
                                className="flex-col items-start gap-1 py-2 data-[highlighted]:bg-transparent data-[highlighted]:text-foreground"
                              >
                                <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
                                  <span className="font-semibold text-foreground text-sm">
                                    {item.label}
                                  </span>
                                  {item.po_no ? (
                                    <span className="rounded-md border border-primary/30 bg-primary/10 px-1.5 py-0.5 text-[10px] font-semibold text-primary">
                                      PO: {item.po_no}
                                    </span>
                                  ) : null}
                                  {item.style ? (
                                    <span className="rounded-md border border-secondary/30 bg-secondary/10 px-1.5 py-0.5 text-[10px] font-semibold text-secondary">
                                      Style: {item.style}
                                    </span>
                                  ) : null}
                                </div>

                                <div className="text-[11px] text-muted-foreground leading-snug">
                                  Available CTN: {item.availableCartons},{" "}
                                  <span className="hidden sm:inline">
                                    Every Carton PCS
                                  </span>
                                  <span className="inline sm:hidden">
                                    PCS/CTN
                                  </span>
                                  : {item.pcs_per_ctn}
                                </div>
                                <div className="text-[11px] text-muted-foreground leading-snug">
                                  Available PCS:{" "}
                                  {item.availablePcs.toLocaleString()}
                                </div>
                              </SelectItem>
                            ))}
                          </SelectContent>
                        </Select>
                        <div className="rounded-xl border border-border/60 bg-background p-3 space-y-1 text-sm">
                          <div className="font-semibold text-foreground">
                            {r.location || "No location selected"}
                          </div>
                          <div className="text-[11px] text-muted-foreground leading-snug">
                            Total CTN: {r.cartons || 0},{" "}
                            <span className="hidden sm:inline">
                              Every Carton PCS
                            </span>
                            <span className="inline sm:hidden">PCS/CTN</span>:{" "}
                            {r.pcs_per_ctn || 0}
                          </div>
                          <div className="text-[11px] text-muted-foreground font-semibold leading-snug">
                            Total PCS: {selectedPcs.toLocaleString()}
                          </div>
                          {r.location &&
                            (() => {
                              const availability = getAvailabilityForLocation(
                                r.location,
                                editing,
                                stockLocationOptions,
                              );
                              if (!availability) return null;
                              return (
                                <div className="text-[11px] text-amber-600 font-medium">
                                  Available: {availability.availableCartons} CTN
                                  /{" "}
                                  {availability.availableTotalPcs.toLocaleString()}{" "}
                                  pcs
                                </div>
                              );
                            })()}
                        </div>
                      </div>
                      <div className="flex flex-col sm:flex-row gap-2 items-stretch sm:items-end w-full">
                        <div className="w-full sm:w-[10rem]">
                          <label className="text-[10px] text-muted-foreground block sm:hidden mb-0.5">
                            CTN{maxCartons > 0 ? ` (max ${maxCartons})` : ""}
                          </label>
                          <Input
                            type="number"
                            min="0"
                            max={maxCartons > 0 ? maxCartons : undefined}
                            placeholder={
                              maxCartons > 0 ? `CTN (max ${maxCartons})` : "CTN"
                            }
                            value={r.cartons || ""}
                            onChange={(e) => {
                              const raw = Math.max(
                                0,
                                Number(e.target.value) || 0,
                              );
                              if (maxCartons > 0 && raw > maxCartons) {
                                toast.error(
                                  `Only ${maxCartons} CTN available at ${r.location}.`,
                                );
                                updateRow(i, { cartons: maxCartons });
                                return;
                              }
                              updateRow(i, { cartons: raw });
                            }}
                            className="w-full text-xs sm:text-sm"
                          />
                        </div>
                        <div className="w-full sm:w-[10rem]">
                          <label className="text-[10px] text-muted-foreground block sm:hidden mb-0.5">
                            PCS / CTN
                          </label>
                          <Input
                            type="number"
                            readOnly
                            placeholder="PCS"
                            value={r.pcs_per_ctn || ""}
                            className="w-full text-xs sm:text-sm bg-muted/60 cursor-not-allowed"
                          />
                        </div>
                        <button
                          type="button"
                          onClick={() =>
                            setRows((p) => p.filter((_, idx) => idx !== i))
                          }
                          className="inline-flex items-center justify-center w-full sm:w-8 h-8 rounded-md border border-border/60 text-muted-foreground hover:bg-destructive hover:text-white hover:border-destructive transition-colors"
                        >

                          ✕
                        </button>
                      </div>
                      {(r.cartons || pcsPerCtn) > 0 && (
                        <div className="text-[11px] sm:text-xs px-1 text-right font-semibold text-foreground">
                          {r.cartons || 0} CTN × {pcsPerCtn} ={" "}
                          <span className="text-primary">
                            {selectedPcs.toLocaleString()} pcs
                          </span>
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
              <Button
                size="sm"
                variant="secondary"
                onClick={() => setRows((p) => [emptyRow(), ...p])}
                className="mt-3 w-full sm:w-auto"
              >
                <Plus className="w-4 h-4 mr-1" /> Add Row
              </Button>
            </div>

            <div className="p-3 rounded-lg bg-muted/50 border border-border/60">
              <div className="text-xs tracking-wider text-muted-foreground font-semibold mb-1">
                Selected
              </div>
              <div className="text-base font-semibold text-foreground">
                {totalSelectedCtn} CTN / {totalSelectedPcs.toLocaleString()} pcs
              </div>
            </div>

            <div>
              <label className="text-xs tracking-wider text-muted-foreground mb-2 block font-semibold">
                Remarks
              </label>
              <textarea
                value={remarksText}
                onChange={(e) => setRemarksText(e.target.value)}
                placeholder="Add any remarks..."
                className="w-full rounded-lg border border-border/60 bg-background px-3 py-2 text-sm text-foreground focus:border-primary focus:outline-none focus:ring-2 focus:ring-primary/20 resize-none"
                rows={3}
              />
            </div>
          </div>
        ) : (
          <>
            {showHeaderFields && (
              <div className="grid grid-cols-1 md:grid-cols-3 gap-3 mb-3">
                <Field label="SI No" value={siNo} onChange={setSiNo} />
                <Field
                  label="Date"
                  value={date}
                  onChange={setDate}
                  type="date"
                />
                <Field label="Challan" value={challan} onChange={setChallan} />
                <Field label="PO No" value={po} onChange={setPo} required />
                <Field label="Style" value={style} onChange={setStyle} required />
              </div>
            )}

            <div className="flex items-center gap-1 border-b border-border/60 mb-3">
              <button
                type="button"
                onClick={() => setAddEntryTab("add-carton")}
                className={`px-4 py-2 text-sm font-semibold border-b-2 transition-colors ${
                  addEntryTab === "add-carton"
                    ? "border-primary text-primary"
                    : "border-transparent text-muted-foreground hover:text-foreground"
                }`}
              >
                Add Carton
              </button>
              <button
                type="button"
                onClick={() => setAddEntryTab("carton-details")}
                className={`px-4 py-2 text-sm font-semibold border-b-2 transition-colors ${
                  addEntryTab === "carton-details"
                    ? "border-primary text-primary"
                    : "border-transparent text-muted-foreground hover:text-foreground"
                }`}
              >
                Carton Details
              </button>
            </div>

            {addEntryTab === "add-carton" ? (
              <div className="space-y-4">
                <div>
                  <div className="flex items-center justify-between mb-3">
                    <h3 className="text-sm font-semibold tracking-wider text-muted-foreground flex items-center gap-2">
                      <Package className="w-4 h-4" /> Add Row Carton
                    </h3>
                    <Button
                      size="sm"
                      variant="secondary"
                      onClick={() => setRows((p) => [emptyRow(), ...p])}
                    >
                      <Plus className="w-4 h-4 mr-1" /> Add Row
                    </Button>
                  </div>

                  <div className="space-y-3">
                    {rows.map((r, i) => {
                      // Only show incomplete rows in Add Carton tab
                      if (r.done) return null;
                      const rowTotal = (r.cartons || 0) * (r.pcs_per_ctn || 0);
                      return (
                        <div
                          key={i}
                          className={`rounded-3xl border border-primary/30 bg-card shadow-sm p-3 sm:p-4 transition-all ${r.done ? "bg-muted/40 opacity-70" : "hover:shadow-md"}`}
                        >
                          <div className="flex justify-end mb-3">
                            <div className="flex flex-wrap items-center gap-2 justify-end">
                              <button
                                type="button"
                                className={`inline-flex items-center justify-center w-9 h-9 rounded-md border transition-colors ${r.done ? "border-amber-500/60 text-amber-600 hover:bg-amber-500/10" : "border-emerald-500/60 text-emerald-600 hover:bg-emerald-500/10"}`}
                                onClick={() => toggleRowDone(i)}
                                aria-label={
                                  r.done ? "Edit row" : "Mark row done"
                                }
                              >
                                {r.done ? (
                                  <Edit className="w-4 h-4" />
                                ) : (
                                  <Check className="w-4 h-4" />
                                )}
                              </button>
                              {canDeleteRow && (
                                <button
                                  type="button"
                                  className="inline-flex items-center justify-center w-9 h-9 rounded-md border border-border/60 text-muted-foreground hover:text-destructive hover:border-destructive transition-colors"
                                  onClick={() => setDeleteIdx(i)}
                                  aria-label="Delete row"
                                >
                                  <Trash2 className="w-4 h-4" />
                                </button>
                              )}
                            </div>
                          </div>

                          <div className="grid grid-cols-1 gap-3">
                            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                              <div>
                                <label className="text-[10px] tracking-wider text-muted-foreground font-semibold mb-1 block">
                                  CTN
                                </label>
                                <NumField
                                  placeholder="0"
                                  value={r.cartons}
                                  disabled={r.done}
                                  onChange={(v) => updateRow(i, { cartons: v })}
                                  className="w-full"
                                />
                              </div>
                              <div>
                                <label className="text-[10px] tracking-wider text-muted-foreground font-semibold mb-1 block">
                                  PCS / CTN
                                </label>
                                <NumField
                                  placeholder="0"
                                  value={r.pcs_per_ctn}
                                  disabled={r.done}
                                  onChange={(v) =>
                                    updateRow(i, { pcs_per_ctn: v })
                                  }
                                  className="w-full"
                                />
                              </div>
                              <div>
                                <label className="text-[10px] tracking-wider text-muted-foreground font-semibold mb-1 block">
                                  Total PCS
                                </label>
                                <div className="h-10 flex items-center rounded-xl border border-border/60 bg-muted/40 px-3 text-sm font-bold text-primary">
                                  {rowTotal > 0
                                    ? rowTotal.toLocaleString()
                                    : "—"}
                                </div>
                              </div>
                            </div>
                            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 mt-2">
                              <div>
                                <label className="text-[10px] tracking-wider text-muted-foreground font-semibold mb-1 block">
                                  Location
                                </label>
                                <Input
                                  placeholder="Location"
                                  value={r.location}
                                  disabled={r.done}
                                  onChange={(e) =>
                                    updateRow(i, { location: e.target.value })
                                  }
                                  className="w-full text-xs sm:text-sm"
                                />
                              </div>
                              <div>
                                <label className="text-[10px] tracking-wider text-muted-foreground font-semibold mb-1 block">
                                  Rack-No
                                </label>
                                <div className="flex items-stretch rounded-md border border-input bg-background overflow-hidden focus-within:ring-2 focus-within:ring-ring/30">
                                  <span className="flex items-center px-2 text-xs sm:text-sm font-semibold text-muted-foreground bg-muted/60 border-r border-input">
                                    Rack-
                                  </span>
                                  <Input
                                    inputMode="numeric"
                                    placeholder="4"
                                    value={(r.rack || "").replace(
                                      /^Rack-?/i,
                                      "",
                                    )}
                                    disabled={r.done}
                                    onChange={(e) => {
                                      const digits = e.target.value.replace(
                                        /\D/g,
                                        "",
                                      );
                                      updateRow(i, {
                                        rack: digits ? `Rack-${digits}` : "",
                                      });
                                    }}
                                    className="w-full text-xs sm:text-sm border-0 rounded-none focus-visible:ring-0 focus-visible:ring-offset-0"
                                  />
                                </div>

                              </div>
                            </div>
                            <div>
                              <label className="text-[10px] tracking-wider text-muted-foreground font-semibold mb-1 block">
                                Remarks
                              </label>
                              <Input
                                placeholder="Remarks"
                                value={r.remarks}
                                disabled={r.done}
                                onChange={(e) =>
                                  updateRow(i, { remarks: e.target.value })
                                }
                                className="w-full text-xs sm:text-sm"
                              />
                            </div>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>
              </div>
            ) : (
              <div className="space-y-4">
                <div>
                  <div className="flex items-center justify-between mb-3">
                    <h3 className="text-sm font-semibold tracking-wider text-muted-foreground flex items-center gap-2">
                      <Package className="w-4 h-4" /> Carton Details
                    </h3>
                  </div>

                  <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2 mb-3">
                    <div className="relative flex-1 min-w-0">
                      <Input
                        type="date"
                        value={detailsFilterDate}
                        onChange={(e) => setDetailsFilterDate(e.target.value)}
                        className="h-9 w-full pr-8 bg-background text-foreground"
                      />
                      {detailsFilterDate ? (
                        <button
                          type="button"
                          onClick={() => setDetailsFilterDate("")}
                          className="absolute right-2 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground"
                          aria-label="Clear date filter"
                        >
                          <X className="w-4 h-4" />
                        </button>
                      ) : null}
                    </div>
                    <Input
                      placeholder="Search carton details"
                      value={detailsSearch}
                      onChange={(e) => setDetailsSearch(e.target.value)}
                      className="h-9 flex-1 min-w-0 w-full"
                    />
                  </div>

                  <div className="space-y-3">
                    {filteredDetailsRows.map((r, i) => {
                      const rowTotal = (r.cartons || 0) * (r.pcs_per_ctn || 0);
                      return (
                        <div
                          key={i}
                          className={`rounded-xl border border-primary/30 bg-card shadow-sm p-2 sm:p-4 transition-all ${r.done ? "bg-muted/40 opacity-70" : "hover:shadow-md"}`}
                        >
                          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 mb-2 sm:mb-3">
                            <div className="min-w-0">
                              {(() => {
                                const timestamp = formatRowTimestamp(
                                  r.updatedAt || r.createdAt,
                                );
                                return timestamp ? (
                                  <div className="text-[10px] font-medium text-muted-foreground">
                                    {timestamp}
                                  </div>
                                ) : null;
                              })()}
                            </div>
                            <div className="flex flex-wrap items-center gap-1 justify-end">
                              <DropdownMenu>
                                <DropdownMenuTrigger asChild>
                                  <button
                                    type="button"
                                    className="inline-flex items-center justify-center w-9 h-9 rounded-md border border-border/60 text-muted-foreground hover:text-foreground hover:border-primary transition-colors"
                                    aria-label="Row actions"
                                  >
                                    <MoreVertical className="w-4 h-4" />
                                  </button>
                                </DropdownMenuTrigger>
                                <DropdownMenuContent
                                  align="end"
                                  className="w-40"
                                >
                                  <DropdownMenuItem
                                    className="gap-2"
                                    onSelect={() => handleEditRow(i)}
                                  >
                                    <Edit className="w-4 h-4" /> Edit
                                  </DropdownMenuItem>
                                  {canDeleteRow && (
                                    <DropdownMenuItem
                                      className="gap-2 text-destructive"
                                      onSelect={() => setDeleteIdx(i)}
                                    >
                                      <Trash2 className="w-4 h-4" /> Delete
                                    </DropdownMenuItem>
                                  )}
                                </DropdownMenuContent>
                              </DropdownMenu>
                            </div>
                          </div>

                          <div className="grid grid-cols-1 gap-3">
                            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                              <div>
                                <label className="text-[10px] tracking-wider text-muted-foreground font-semibold mb-1 block">
                                  Total CTN
                                </label>
                                <div className="h-9 flex items-center rounded-md border border-border/60 bg-muted/40 px-3 text-xs sm:text-sm font-bold text-primary">
                                  {r.cartons || "—"}
                                </div>
                              </div>
                              <div>
                                <label className="text-[10px] tracking-wider text-muted-foreground font-semibold mb-1 block">
                                  Pcs / CTN
                                </label>
                                <div className="h-9 flex items-center rounded-md border border-border/60 bg-muted/40 px-3 text-xs sm:text-sm font-bold text-primary">
                                  {r.pcs_per_ctn || "—"}
                                </div>
                              </div>
                              <div>
                                <label className="text-[10px] tracking-wider text-muted-foreground font-semibold mb-1 block">
                                  Total Pcs
                                </label>
                                <div className="h-9 flex items-center rounded-md border border-border/60 bg-muted/40 px-3 text-xs sm:text-sm font-bold text-primary">
                                  {rowTotal > 0
                                    ? rowTotal.toLocaleString()
                                    : "—"}
                                </div>
                              </div>
                            </div>
                            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                              <div>
                                <label className="text-[10px] tracking-wider text-muted-foreground font-semibold mb-1 block">
                                  Location
                                </label>
                                <div className="h-9 flex items-center rounded-md border border-border/60 bg-muted/40 px-3 text-xs sm:text-sm font-semibold text-foreground">
                                  {r.location || "—"}
                                </div>
                              </div>
                              <div>
                                <label className="text-[10px] tracking-wider text-muted-foreground font-semibold mb-1 block">
                                  Rack-No
                                </label>
                                <div className="h-9 flex items-center rounded-md border border-border/60 bg-muted/40 px-3 text-xs sm:text-sm font-semibold text-foreground">
                                  {r.rack || "—"}
                                </div>
                              </div>
                            </div>
                            <div>
                              <label className="text-[10px] tracking-wider text-muted-foreground font-semibold mb-1 block">
                                Remarks
                              </label>
                              <div className="h-9 flex items-center rounded-md border border-border/60 bg-muted/40 px-3 text-xs sm:text-sm font-semibold text-foreground truncate">
                                {r.remarks || "—"}
                              </div>
                            </div>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>

                <div className="mt-4 p-4 rounded-xl bg-gradient-to-r from-primary/10 to-primary/5 border border-primary/30 grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <div className="text-[10px] tracking-wider text-muted-foreground font-semibold">
                      Total CTN
                    </div>
                    <div className="text-xl font-bold text-foreground">
                      {totalSelectedCtn.toLocaleString()}
                    </div>
                  </div>
                  <div className="text-left sm:text-right">
                    <div className="text-[10px] tracking-wider text-muted-foreground font-semibold">
                      Total PCS
                    </div>
                    <div className="text-xl font-bold text-primary">
                      {totalSelectedPcs.toLocaleString()}
                    </div>
                  </div>
                </div>
              </div>
            )}
          </>
        )}

        <DialogFooter>
          <Button variant="ghost" onClick={() => onOpenChange(false)}>
            Cancel
          </Button>
          <Button
            onClick={() => {
              if (!isIssueEntry && addEntryTab === "add-carton") {
                submitAddCarton();
                return;
              }
              save(rows);
            }}

            disabled={saving}
            className="bg-primary hover:bg-primary/90"
          >
            {saving
              ? "Saving…"
              : isIssueEntry
                ? "Issue"
                : editing
                  ? "Save Changes"
                  : "Add Entry"}
          </Button>
        </DialogFooter>
      </DialogContent>

      <ConfirmDeleteDialog
        open={deleteIdx !== null}
        options={{
          title: "Delete this row?",
          description: `Row #${(deleteIdx ?? 0) + 1} will be removed from the carton details.`,
          confirmLabel: "Delete row",
          note: "This action cannot be undone.",
        }}
        onCancel={() => setDeleteIdx(null)}
        onConfirm={confirmDeleteRow}
      />
    </Dialog>
  );
}

function Field({
  label,
  value,
  onChange,
  type = "text",
  required,
  suggestions,
}: {
  label: string;
  value: string;
  onChange: (v: string) => void;
  type?: string;
  required?: boolean;
  suggestions?: string[];
}) {
  const listId = suggestions?.length
    ? `sugg-${label.replace(/[^a-z0-9]+/gi, "-").toLowerCase()}`
    : undefined;
  return (
    <div>
      <label className="text-xs tracking-wider text-muted-foreground mb-1 block">
        {label}
        {required && <span className="text-destructive ml-1">*</span>}
      </label>
      <Input
        type={type}
        required={required}
        aria-required={required}
        value={value}
        list={listId}
        autoComplete="off"
        onChange={(e) => onChange(e.target.value)}
        className={
          required && !value.trim() ? "border-destructive/60" : undefined
        }
      />
      {listId && (
        <datalist id={listId}>
          {suggestions!.map((s) => (
            <option key={s} value={s} />
          ))}
        </datalist>
      )}
    </div>
  );
}


function NumField({
  value,
  onChange,
  placeholder,
  className,
  disabled,
}: {
  value: number;
  onChange: (v: number) => void;
  placeholder?: string;
  className?: string;
  disabled?: boolean;
}) {
  return (
    <Input
      className={className}
      type="number"
      min={0}
      placeholder={placeholder}
      disabled={disabled}
      value={value || ""}
      onChange={(e) => onChange(Math.max(0, Number(e.target.value) || 0))}
      onKeyDown={(e) => {
        if (e.key === "-" || e.key === "e") e.preventDefault();
      }}
    />
  );
}

function IssueCard({
  icon,
  label,
  cartons,
  pcs,
}: {
  icon: React.ReactNode;
  label: string;
  cartons: number;
  pcs: number;
}) {
  return (
    <div className="p-4 rounded-lg border border-border/60 bg-muted/30 transition-all duration-300 hover:shadow-md hover:border-primary/50 hover:bg-muted/50">
      <div className="flex items-center gap-2 mb-2">
        {icon}
        <span className="text-sm font-semibold text-foreground">{label}</span>
      </div>
      <div className="text-right">
        <div className="text-xs text-muted-foreground">CTN / PCS</div>
        <div className="text-base sm:text-lg font-bold text-foreground">
          {cartons} / {pcs.toLocaleString()}
        </div>
      </div>
    </div>
  );
}
