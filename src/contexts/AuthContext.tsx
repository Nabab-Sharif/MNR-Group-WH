import React, {
  createContext,
  useContext,
  useState,
  useEffect,
  ReactNode,
} from "react";
import { supabase } from "@/integrations/supabase/client";
import { joinPresence, leavePresence } from "@/lib/presence";
import { getDeviceInfo } from "@/lib/deviceInfo";
import {
  clearSessionToken,
  getSessionToken,
  setSessionToken,
} from "@/lib/session";

export interface WarehouseUser {
  id: string;
  access_id: string;
  name: string;
  role: string;
  unit_id: string | null;
  phone: string | null;
  destination: string | null;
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
  is_active: boolean;
  buyer_ids?: string[];
}

interface AuthContextType {
  user: WarehouseUser | null;
  loading: boolean;
  login: (accessId: string) => Promise<{ success: boolean; error?: string }>;
  logout: () => void;
  refresh: () => Promise<void>;
}

const AuthContext = createContext<AuthContextType | undefined>(undefined);
const STORAGE_KEY = "mnr_warehouse_user";

// buyer_ids are resolved server-side and returned with the profile
function attachBuyers(profile: any): WarehouseUser {
  return {
    ...(profile as WarehouseUser),
    buyer_ids: Array.isArray(profile?.buyer_ids) ? profile.buyer_ids : [],
  };
}

// Fire-and-forget login audit (time / browser / device / OS)
function recordLogin(_userId: string) {
  const info = getDeviceInfo();
  supabase.functions
    .invoke("admin-operations", {
      body: {
        action: "record-login",
        token: getSessionToken(),
        loginInfo: { browser: info.browser, device: info.device, os: info.os },
      },
    })
    .catch(() => {});
}

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<WarehouseUser | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    const stored = getSessionToken() ? localStorage.getItem(STORAGE_KEY) : null;
    if (!getSessionToken()) localStorage.removeItem(STORAGE_KEY);
    if (stored) {
      try {
        const u = JSON.parse(stored);
        setUser(u);
        if (u?.id) joinPresence(u.id);
      } catch {
        /* ignore */
      }
    }
    setLoading(false);
  }, []);

  const persist = (u: WarehouseUser) => {
    setUser(u);
    localStorage.setItem(STORAGE_KEY, JSON.stringify(u));
    joinPresence(u.id);
  };

  const login = async (accessId: string) => {
    const id = accessId.trim();
    if (!id) return { success: false, error: "Enter your Access ID" };

    const res = await supabase.functions.invoke("admin-operations", {
      body: { action: "login", accessId: id },
    });
    let profile = res.data?.data;
    let token = res.data?.token as string | undefined;

    if (!profile) {
      // First-run only: the server decides whether this Access ID is the
      // configured super admin. The app never holds that value.
      const boot = await supabase.functions.invoke("admin-operations", {
        body: { action: "bootstrap-super-admin", accessId: id },
      });
      if (!boot.data?.data) {
        return {
          success: false,
          error: res.data?.error || "Access ID not found.",
        };
      }
      profile = boot.data.data;
      token = boot.data.token;
    }

    if (!profile || !token) {
      return { success: false, error: "Access ID not found." };
    }

    setSessionToken(token);
    persist(attachBuyers(profile));
    recordLogin(profile.id);
    return { success: true };
  };

  const logout = () => {
    leavePresence();
    setUser(null);
    localStorage.removeItem(STORAGE_KEY);
    clearSessionToken();
  };

  const refresh = async () => {
    if (!user) return;
    const res = await supabase.functions.invoke("admin-operations", {
      body: { action: "get-user", token: getSessionToken() },
    });
    const data = res.data?.data;
    if (data) persist(attachBuyers(data));
  };

  return (
    <AuthContext.Provider value={{ user, loading, login, logout, refresh }}>
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error("useAuth must be used within AuthProvider");
  return ctx;
}

export const isSuperAdmin = (u: WarehouseUser | null) =>
  u?.role === "super_admin";
export const isAdmin = (u: WarehouseUser | null) =>
  u?.role === "super_admin" || u?.role === "admin";
export const isManagement = (u: WarehouseUser | null) =>
  u?.role === "management" || isAdmin(u);
export const isStoreManager = (u: WarehouseUser | null) =>
  u?.role === "store_manager";
export const isStoreUser = (u: WarehouseUser | null) =>
  u?.role === "store_user" || u?.role === "user";
// Can view/manage a specific unit
export const canAccessUnit = (
  u: WarehouseUser | null,
  unitId: string | null | undefined,
) => {
  if (!u || !unitId) return false;
  if (isManagement(u)) return true;
  if (isStoreManager(u)) return u.unit_id === unitId;
  if (isStoreUser(u)) return u.unit_id === unitId;
  return false;
};
export const canAccessBuyer = (
  u: WarehouseUser | null,
  buyer: { id: string; unit_id: string } | null | undefined,
) => {
  if (!u || !buyer) return false;
  if (isManagement(u)) return true;
  if (isStoreManager(u)) return u.unit_id === buyer.unit_id;
  if (isStoreUser(u)) return (u.buyer_ids || []).includes(buyer.id);
  return false;
};
