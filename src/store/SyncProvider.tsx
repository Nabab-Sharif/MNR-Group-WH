import { useEffect } from "react";
import { useAuth } from "@/contexts/AuthContext";
import { startSync } from "./sync";

export default function SyncProvider({
  children,
}: {
  children: React.ReactNode;
}) {
  const { user } = useAuth();
  useEffect(() => {
    startSync(user?.id);
  }, [user?.id]);
  return <>{children}</>;
}
