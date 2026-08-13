import { useEffect, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { ConfirmDeleteDialog } from "@/components/ConfirmDeleteDialog";
import { toast } from "sonner";

import {
  Shield,
  ChevronLeft,
  ChevronDown,
  Bell,
  User as UserIcon,
  Palette,
  Check,
  Trash2,
  LogOut,
  AlertTriangle,
} from "lucide-react";
import {
  useAuth,
  isAdmin,
  isManagement,
  isStoreUser,
} from "@/contexts/AuthContext";
import { useTheme, THEMES, ThemeKey } from "@/contexts/ThemeContext";
import { Button } from "@/components/ui/button";
import {
  markAllNotificationsRead,
  deleteNotification,
  clearNotifications,
  listNotifications,
  locateEntry,
} from "@/services/AdminService";
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@/components/ui/popover";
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
import { useAppSelector } from "@/store/hooks";
import logo from "@/assets/mnr-logo.jpg";

interface Props {
  title: string;
  subtitle?: string;
  backTo?: string;
}

interface Notif {
  id: string;
  title: string;
  body: string | null;
  is_read: boolean;
  created_at: string;
  entry_id: string | null;
}

// Map entry type → notification accent color (thin colored border on all sides)
const TYPE_ACCENT: Record<
  string,
  { border: string; dot: string; label: string }
> = {
  recv: { border: "border-sky-400/70", dot: "bg-sky-500", label: "RECV" },
  stock: {
    border: "border-emerald-400/70",
    dot: "bg-emerald-500",
    label: "STOCK",
  },
  ship: { border: "border-orange-400/70", dot: "bg-orange-500", label: "SHIP" },
  sample: {
    border: "border-violet-400/70",
    dot: "bg-violet-500",
    label: "SAMPLE",
  },
  inspection: {
    border: "border-pink-400/70",
    dot: "bg-pink-500",
    label: "INSPECTION",
  },
  default: { border: "border-primary/40", dot: "bg-primary", label: "" },
};

function detectType(n: Notif, entryType?: string | null): string {
  if (entryType) return entryType;
  const t = (n.title || "").toUpperCase();
  for (const k of ["recv", "stock", "ship", "sample", "inspection"]) {
    if (t.includes(k.toUpperCase())) return k;
  }
  return "default";
}

export default function AppHeader({ title, subtitle, backTo }: Props) {
  const { user, logout } = useAuth();
  const { theme, setTheme } = useTheme();
  const nav = useNavigate();
  const [notifs, setNotifs] = useState<Notif[]>([]);
  const [themesOpen, setThemesOpen] = useState(false);
  const [clearOpen, setClearOpen] = useState(false);
  const showBell = isManagement(user) || user?.role === "store_manager";

  const canClearNotifications =
    user && (isAdmin(user) || user.perm_clear_notifications);
  const entriesById = useAppSelector((s) => s.carton_entries.byId);
  // Hide back button for store users only on their first/default page (when backTo is "/").
  // On other pages they navigate to, the back button will be shown.
  const hideBack = isStoreUser(user) && backTo === "/";

  const loadNotifs = async () => {
    if (!user || !showBell) return;
    const data = await listNotifications(20).catch(() => []);
    setNotifs((data as Notif[]) || []);
  };

  const playNotifSound = () => {
    try {
      const Ctx =
        (window as any).AudioContext || (window as any).webkitAudioContext;
      if (!Ctx) return;
      const ctx = new Ctx();
      const now = ctx.currentTime;
      const gain = ctx.createGain();
      gain.gain.setValueAtTime(0.0001, now);
      gain.gain.exponentialRampToValueAtTime(0.25, now + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.55);
      gain.connect(ctx.destination);
      [880, 1320].forEach((freq, i) => {
        const osc = ctx.createOscillator();
        osc.type = "sine";
        osc.frequency.setValueAtTime(freq, now + i * 0.16);
        osc.connect(gain);
        osc.start(now + i * 0.16);
        osc.stop(now + i * 0.16 + 0.25);
      });
      setTimeout(() => ctx.close().catch(() => {}), 900);
    } catch {}
  };

  useEffect(() => {
    if (!user || !showBell) return;
    let known = 0;
    const poll = async () => {
      const data = (await listNotifications(20).catch(() => [])) as Notif[];
      if (data && data.length) {
        const unreadCount = data.filter((n) => !n.is_read).length;
        if (known && unreadCount > known) playNotifSound();
        known = unreadCount;
      }
      setNotifs(data || []);
    };
    poll();
    const timer = setInterval(() => {
      if (typeof document !== "undefined" && document.hidden) return;
      poll();
    }, 15000);
    return () => clearInterval(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [user?.id, showBell]);

  const unread = notifs.filter((n) => !n.is_read).length;

  const markAllRead = async () => {
    if (!user || unread === 0) return;
    await markAllNotificationsRead(user.id).catch(() => {});
    loadNotifs();
  };

  const deleteOne = (id: string, e: React.MouseEvent) => {
    e.stopPropagation();
    if (!user) return;
    setDeleteTarget(id);
  };

  const confirmDeleteOne = async () => {
    if (!user || !deleteTarget) return;
    const id = deleteTarget;
    setDeleteTarget(null);
    // Only delete this user's own notification row — other users still keep theirs.
    setNotifs((prev) => prev.filter((n) => n.id !== id));
    await deleteNotification(user.id, id).catch(() => {});
  };

  const [deleteTarget, setDeleteTarget] = useState<string | null>(null);

  const clearAll = async () => {
    if (!user || notifs.length === 0) return;
    setClearOpen(true);
  };

  const confirmClear = async () => {
    if (!user) return;
    setNotifs([]);
    await clearNotifications(user.id).catch(() => {});
    setClearOpen(false);
  };

  const handleNotifClick = async (n: Notif) => {
    if (!n.entry_id) return;
    const cached: any = entriesById[n.entry_id];
    let buyerId: string | undefined = cached?.buyer_id;
    let unitId: string | undefined = cached?.unit_id;
    let entryType: string | undefined = cached?.entry_type;

    if (!buyerId) {
      // Resolved server-side (tables are not readable from the browser).
      const data = await locateEntry(n.entry_id).catch(() => null);
      buyerId = (data as any)?.buyer_id;
      entryType = (data as any)?.entry_type ?? entryType;
      unitId = (data as any)?.unit_id;
    }
    if (!buyerId) {
      toast.error("Entry not found — it may have been deleted");
      return;
    }
    // Issue / return notifications open the issue history dialog directly.
    const title = (n.title || "").toLowerCase();
    const isIssueNotif =
      ["sample", "inspection", "ship"].includes(entryType || "") ||
      /issue|return/.test(title);
    const suffix = isIssueNotif ? "&history=1" : "";
    // Always land directly on the buyer's entry table row and highlight it.
    nav(`/buyer/${buyerId}?highlight=${n.entry_id}${suffix}`);
  };


  return (
    <>
      <header className="app-header text-foreground bg-card/60 backdrop-blur-md">
        <div className="w-full px-2 sm:px-4 py-2 sm:py-3 flex items-center gap-2 sm:gap-3">
          <button
            type="button"
            onClick={() => nav("/")}
            className="w-9 h-9 sm:w-12 sm:h-12 rounded-full bg-white flex items-center justify-center overflow-hidden ring-2 ring-primary/40 shadow shrink-0"
            aria-label="Go to home"
          >
            <img
              src={logo}
              alt="MNR Group"
              className="w-8 h-8 sm:w-11 sm:h-11 object-contain"
            />
          </button>
          <div className="flex-1 min-w-0">
            <h1 className="font-display font-bold text-[13px] sm:text-lg leading-tight truncate tracking-tight">
              {title}
            </h1>
            {subtitle && (
              <p className="text-[10px] sm:text-xs text-muted-foreground truncate">
                {subtitle}
              </p>
            )}
          </div>

          <div className="flex items-center gap-2">
            {showBell && (
              <Popover
                onOpenChange={(o) => {
                  if (o) markAllRead();
                }}
              >
                <PopoverTrigger asChild>
                  <Button
                    variant="secondary"
                    size="sm"
                    className="bg-muted/60 hover:bg-muted text-foreground border border-border/50 relative"
                  >
                    <Bell className="w-4 h-4" />
                    {unread > 0 && (
                      <span className="absolute -top-1 -right-1 min-w-[18px] h-[18px] px-1 rounded-full bg-primary text-[10px] font-bold flex items-center justify-center text-primary-foreground">
                        {unread > 99 ? "99+" : unread}
                      </span>
                    )}
                  </Button>
                </PopoverTrigger>
                <PopoverContent
                  align="end"
                  className="w-[92vw] sm:w-[420px] lg:w-[560px] p-0 max-h-[480px] overflow-hidden border-2 border-primary/30 shadow-xl rounded-2xl bg-card"
                >
                  <div className="px-4 py-3 bg-gradient-to-br from-primary/10 to-secondary/10 border-b border-border flex items-center justify-between gap-2">
                    <span className="font-semibold text-sm">Notifications</span>
                    {canClearNotifications && notifs.length > 0 && (
                      <button
                        onClick={clearAll}
                        className="inline-flex items-center gap-1 text-[11px] font-medium text-destructive hover:bg-destructive/10 px-2 py-1 rounded-md transition-colors"
                      >
                        <Trash2 className="w-3 h-3" /> Clear all
                      </button>
                    )}
                  </div>
                  <div className="overflow-y-auto max-h-[calc(480px-112px)]">
                    {notifs.length === 0 ? (
                      <div className="p-6 text-sm text-muted-foreground text-center">
                        No notifications
                      </div>
                    ) : (
                      <ul className="p-2 space-y-2">
                        {notifs.map((n) => {
                          const entry: any = n.entry_id
                            ? entriesById[n.entry_id]
                            : null;
                          const type = detectType(n, entry?.entry_type);
                          const accent =
                            TYPE_ACCENT[type] || TYPE_ACCENT.default;
                          return (
                            <li
                              key={n.id}
                              onClick={() => handleNotifClick(n)}
                              className={`group relative rounded-xl px-3 py-2 pr-9 border ${accent.border} bg-card shadow-sm ${n.is_read ? "" : "bg-primary/5"} ${n.entry_id ? "cursor-pointer hover:bg-muted/60" : ""} transition-colors`}
                            >
                              <div className="flex items-center gap-2 min-w-0">
                                <span
                                  className={`w-2 h-2 rounded-full ${accent.dot} shrink-0`}
                                />
                                <div className="text-xs font-medium text-foreground flex-1 min-w-0 break-words">
                                  {n.title}
                                </div>
                              </div>
                              {n.body && (
                                <div className="text-xs text-muted-foreground mt-0.5 pl-4 break-words">
                                  {n.body}
                                </div>
                              )}
                              <div className="text-[10px] text-muted-foreground mt-1 pl-4">
                                {new Date(n.created_at).toLocaleString()}
                              </div>
                              <button
                                onClick={(e) => deleteOne(n.id, e)}
                                aria-label="Delete notification"
                                className="absolute top-2 right-2 inline-flex items-center justify-center w-6 h-6 rounded-full text-muted-foreground hover:text-destructive hover:bg-destructive/10 opacity-100 transition-colors shrink-0"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            </li>
                          );
                        })}
                      </ul>
                    )}
                  </div>
                  {notifs.length > 0 && canClearNotifications && (
                    <div className="px-4 py-2 border-t border-border bg-muted/30 flex justify-end">
                      <button
                        onClick={clearAll}
                        className="inline-flex items-center gap-1 text-[11px] font-medium text-destructive hover:bg-destructive/10 px-2 py-1 rounded-md transition-colors"
                      >
                        <Trash2 className="w-3 h-3" /> Clear all
                      </button>
                    </div>
                  )}
                </PopoverContent>
              </Popover>
            )}
            {isAdmin(user) && (
              <Link to="/admin">
                <Button
                  variant="secondary"
                  size="sm"
                  className="bg-muted/60 hover:bg-muted text-foreground border border-border/50"
                >
                  <Shield className="w-4 h-4 mr-1" /> Admin
                </Button>
              </Link>
            )}

            {/* Profile — shows name, designation, themes only */}
            <Popover>
              <PopoverTrigger asChild>
                <Button
                  variant="secondary"
                  size="sm"
                  className="bg-muted/60 hover:bg-muted text-foreground border border-border/50"
                >
                  <UserIcon className="w-4 h-4" />
                </Button>
              </PopoverTrigger>
              <PopoverContent
                align="end"
                className="w-72 p-0 overflow-hidden border-2 border-primary/30 shadow-xl rounded-2xl bg-card"
              >
                {/* User summary */}
                <div className="px-4 py-3 bg-gradient-to-br from-primary/10 to-secondary/10 border-b border-border">
                  <div className="flex items-center gap-3">
                    <div className="w-10 h-10 rounded-full bg-primary/20 border border-primary/40 flex items-center justify-center font-bold text-primary">
                      {(user?.name || "?").slice(0, 1).toUpperCase()}
                    </div>
                    <div className="min-w-0">
                      <div className="font-semibold text-sm truncate">
                        {user?.name || "User"}
                      </div>
                      <div className="text-[11px] text-muted-foreground truncate">
                        Designation:{" "}
                        {user?.destination || (
                          <span className="capitalize">
                            {user?.role?.replace(/_/g, " ")}
                          </span>
                        )}
                      </div>
                    </div>
                  </div>
                </div>

                {/* Themes */}
                <div className="px-4 py-3">
                  <button
                    type="button"
                    onClick={() => setThemesOpen((v) => !v)}
                    className="w-full flex items-center justify-between gap-2 text-[11px] tracking-wider text-muted-foreground font-semibold hover:text-foreground transition-colors"
                  >
                    <span className="flex items-center gap-1.5">
                      <Palette className="w-3.5 h-3.5" /> Themes
                    </span>
                    <span className="flex items-center gap-1 normal-case tracking-normal">
                      {THEMES.find((t) => t.key === theme)?.label}
                      <ChevronDown
                        className={`w-3.5 h-3.5 transition-transform ${themesOpen ? "rotate-180" : ""}`}
                      />
                    </span>
                  </button>
                  {themesOpen && (
                    <div className="grid grid-cols-2 gap-2 mt-2 max-h-64 overflow-y-auto pr-1 animate-fade-in">
                      {THEMES.map((t) => (
                        <ThemeSwatch
                          key={t.key}
                          k={t.key}
                          label={t.label}
                          swatch={t.swatch}
                          active={theme === t.key}
                          onClick={() => setTheme(t.key)}
                        />
                      ))}
                    </div>
                  )}
                </div>

                {/* Logout */}
                <div className="px-4 py-3 border-t border-border bg-muted/30">
                  <button
                    type="button"
                    onClick={() => {
                      logout();
                      nav("/login");
                    }}
                    className="w-full flex items-center justify-center gap-2 rounded-lg bg-destructive/10 text-destructive hover:bg-destructive/20 border border-destructive/30 px-3 py-2 text-sm font-semibold transition-colors"
                  >
                    <LogOut className="w-4 h-4" /> Logout
                  </button>
                </div>
              </PopoverContent>
            </Popover>
          </div>
        </div>
      </header>
      {backTo && !hideBack && (
        <div className="w-full px-4 pt-3">
          <button
            onClick={() => nav(backTo)}
            aria-label="Back"
            title="Back"
            className="inline-flex items-center justify-center w-9 h-9 rounded-full bg-card border border-border text-foreground hover:border-primary/60 hover:text-primary transition-colors shadow-sm"
          >
            <ChevronLeft className="w-4 h-4" />
          </button>
        </div>
      )}

      <ConfirmDeleteDialog
        open={clearOpen}
        options={{
          title: "Clear all notifications?",
          description:
            "Every notification in your inbox will be removed permanently. Other users are not affected.",
          target: `${notifs.length} notification(s)`,
          confirmLabel: "Clear all",
          note: "This action cannot be undone.",
        }}
        onCancel={() => setClearOpen(false)}
        onConfirm={confirmClear}
      />

      <ConfirmDeleteDialog
        open={!!deleteTarget}
        options={{
          title: "Delete this notification?",
          description:
            "This notification will be removed from your inbox only. Other users keep theirs.",
          target:
            notifs.find((n) => n.id === deleteTarget)?.title || undefined,
          confirmLabel: "Delete",
          note: "This action cannot be undone.",
        }}
        onCancel={() => setDeleteTarget(null)}
        onConfirm={confirmDeleteOne}
      />
    </>
  );
}

function ThemeSwatch({
  k,
  label,
  swatch,
  active,
  onClick,
}: {
  k: ThemeKey;
  label: string;
  swatch: string[];
  active: boolean;
  onClick: () => void;
}) {
  return (
    <button
      onClick={onClick}
      className={`relative text-left rounded-xl border p-2 transition-all ${active ? "border-primary ring-2 ring-primary/30" : "border-border hover:border-primary"}`}
    >
      <div className="flex gap-0.5 mb-1.5 h-6 rounded-md overflow-hidden">
        {swatch.map((c, i) => (
          <div key={i} className="flex-1" style={{ background: c }} />
        ))}
      </div>
      <div
        className={`text-[11px] font-semibold leading-tight truncate ${active ? "text-primary" : "text-foreground hover:text-primary"}`}
      >
        {label}
      </div>
      {active && (
        <span className="absolute -top-1.5 -right-1.5 w-5 h-5 rounded-full bg-primary text-primary-foreground flex items-center justify-center">
          <Check className="w-3 h-3" />
        </span>
      )}
    </button>
  );
}
