import { useState } from "react";
import { useNavigate } from "react-router-dom";
import { useAuth } from "@/contexts/AuthContext";
import { useTheme, THEMES, ThemeKey } from "@/contexts/ThemeContext";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import {
  Package,
  Loader2,
  BarChart2,
  ShieldCheck,
  Eye,
  EyeOff,
  Phone,
  ArrowRight,
  Zap,
} from "lucide-react";
import { toast } from "sonner";
import logoImg from "@/assets/mnr-logo.jpg";

const FEATURES = [
  { icon: Package, label: "Live Stock", desc: "Real-time inventory levels" },
  { icon: BarChart2, label: "Analytics", desc: "Insightful warehouse reports" },
  { icon: ShieldCheck, label: "Secure Access", desc: "Role-based permissions" },
  { icon: Zap, label: "Fast Sync", desc: "Offline-first, real-time sync" },
];

export default function Login() {
  const [accessId, setAccessId] = useState("");
  const [showId, setShowId] = useState(false);
  const [loading, setLoading] = useState(false);
  const { login } = useAuth();
  const { theme } = useTheme();
  const nav = useNavigate();
  const logo = logoImg;

  const currentTheme = THEMES.find((t) => t.key === theme) as
    | (typeof THEMES)[number]
    | undefined;
  const glowPrimary = currentTheme?.swatch[2] || "#22d3ee";
  const glowSecondary = currentTheme?.swatch[3] || "#10b981";

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (loading) return;
    setLoading(true);
    const res = await login(accessId);
    setLoading(false);
    if (res.success) {
      toast.success("Welcome");
      nav("/");
    } else {
      toast.error(res.error || "Login failed");
    }
  };

  return (
    <div className="relative min-h-screen bg-background overflow-hidden flex items-center justify-center px-6 py-8 sm:px-8 lg:px-12">
      {/* Light ambient background */}
      <div className="absolute inset-0 pointer-events-none">
        <div className="absolute inset-0 opacity-[0.35] login-grid" />
        <div className="aurora-blob w-[420px] h-[420px] bg-primary/20 -top-24 -left-24" />
        <div className="aurora-blob w-[360px] h-[360px] bg-secondary/20 bottom-10 right-10" />
        <div className="aurora-blob w-[280px] h-[280px] bg-primary/10 top-1/2 left-1/3" />
      </div>

      <div className="relative z-10 w-full max-w-8xl grid grid-cols-1 lg:grid-cols-2 gap-8 xl:gap-24 items-center">
        {/* Left: marketing content */}
        <div className="hidden lg:flex lg:flex-col lg:items-start lg:justify-center h-full px-4 xl:px-0">
          <div className="w-full max-w-2xl">
            <div className="inline-flex items-center gap-2 mb-5 md:mb-6 px-3 py-1.5 rounded-full bg-primary/10 text-primary text-xs sm:text-sm font-medium">
              <Zap className="w-3.5 h-3.5" />
              Smart Stock Monitoring
            </div>

            <h1 className="font-display text-4xl sm:text-5xl lg:text-6xl xl:text-7xl font-bold leading-[1.05] text-foreground tracking-tight">
              MNR Group
              <span className="block text-primary mt-2 lg:mt-3">
                Finished Goods
              </span>
              <span className="block text-foreground/90 mt-1">Warehouse</span>
            </h1>

            <p className="mt-5 lg:mt-6 text-base lg:text-lg text-muted-foreground max-w-md leading-relaxed">
              Track carton inventory, manage shipments, and keep every unit in
              sync with a secure, modern warehouse platform.
            </p>

            <div className="mt-8 lg:mt-10 grid grid-cols-2 gap-3 sm:gap-4">
              {FEATURES.map((feature) => (
                <div
                  key={feature.label}
                  className="group flex items-start gap-3 bg-card border border-border/70 rounded-2xl p-4 shadow-sm hover:shadow-md transition-all hover:-translate-y-0.5"
                >
                  <div className="w-10 h-10 rounded-xl bg-primary/10 flex items-center justify-center shrink-0">
                    <feature.icon className="w-5 h-5 text-primary" />
                  </div>
                  <div>
                    <div className="text-sm font-semibold text-foreground">
                      {feature.label}
                    </div>
                    <div className="text-xs text-muted-foreground mt-0.5">
                      {feature.desc}
                    </div>
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>

        {/* Right: access card */}
        <div className="flex items-center justify-end px-4 xl:px-0">
          <div className="relative w-full max-w-lg rounded-3xl p-6 sm:p-8 bg-card/90 backdrop-blur-md border border-border shadow-elevated overflow-hidden">
            <div
              className="pointer-events-none absolute inset-0"
              style={{
                backgroundImage: `radial-gradient(circle at top left, ${glowPrimary}33, transparent 28%), radial-gradient(circle at bottom right, ${glowSecondary}22, transparent 32%)`,
              }}
            />
            <div
              className="pointer-events-none absolute top-8 left-10 w-40 h-40 rounded-full blur-3xl"
              style={{ backgroundColor: `${glowPrimary}22` }}
            />
            <div
              className="pointer-events-none absolute bottom-8 right-10 w-36 h-36 rounded-full blur-3xl"
              style={{ backgroundColor: `${glowSecondary}22` }}
            />
            <div className="relative z-10 flex flex-col items-center">
              <div className="w-24 h-24 sm:w-28 sm:h-28 rounded-full overflow-hidden bg-white ring-4 ring-border shadow-card flex items-center justify-center mb-4">
                <img
                  src={logo}
                  alt="MNR Group finished goods warehouse logo"
                  className="w-full h-full object-cover"
                />
              </div>

              <h2 className="text-xl sm:text-2xl font-bold text-foreground">
                Welcome back
              </h2>
              <p className="text-xs sm:text-sm text-muted-foreground text-center">
                Sign in with your Access ID to continue
              </p>
            </div>

            <form onSubmit={submit} className="mt-6 space-y-4">
              <div>
                <label className="text-xs tracking-wider text-muted-foreground mb-2 block">
                  ACCESS ID
                </label>
                <div className="relative">
                  <Input
                    type={showId ? "text" : "password"}
                    value={accessId}
                    onChange={(e) => setAccessId(e.target.value)}
                    placeholder="Enter your Access ID"
                    className="bg-input border-border text-base h-12 pr-11"
                    autoFocus
                    autoComplete="off"
                  />
                  <button
                    type="button"
                    onClick={() => setShowId((v) => !v)}
                    aria-label={showId ? "Hide access ID" : "Show access ID"}
                    className="absolute right-3 top-1/2 -translate-y-1/2 inline-flex items-center justify-center w-8 h-8 rounded-md text-muted-foreground hover:text-foreground hover:bg-muted"
                  >
                    {showId ? (
                      <EyeOff className="w-4 h-4" />
                    ) : (
                      <Eye className="w-4 h-4" />
                    )}
                  </button>
                </div>
              </div>

              <Button
                type="submit"
                disabled={loading}
                className="w-full h-12 font-semibold group"
              >
                {loading ? (
                  <Loader2 className="w-4 h-4 animate-spin" />
                ) : (
                  <span className="inline-flex items-center gap-2">
                    Sign In{" "}
                    <ArrowRight className="w-4 h-4 group-hover:translate-x-0.5 transition-transform" />
                  </span>
                )}
              </Button>

              {/* Secure notice */}
              <div className="flex items-center justify-center gap-2 rounded-lg border border-border/60 bg-muted/50 px-3 py-2.5 text-xs text-muted-foreground">
                <div className="w-6 h-6 rounded-full bg-primary/10 flex items-center justify-center shrink-0">
                  <ShieldCheck className="w-3.5 h-3.5 text-primary" />
                </div>
                <span className="text-center font-medium">
                  Encrypted access · authorised personnel only
                </span>
              </div>

              {/* Contact assistance card */}
              <div className="rounded-2xl border border-primary/20 bg-primary/5 p-3.5 sm:p-4 flex items-center justify-between gap-3">
                <div>
                  <p className="text-sm sm:text-base font-semibold text-foreground">
                    Web App Assistance:{" "}
                    <span className="text-primary">Nabab Sharif</span>
                  </p>
                  <p className="text-[10px] sm:text-xs text-muted-foreground mt-0.5">
                    Need an Access ID? Contact for help.
                  </p>
                </div>
                <a
                  href="tel:01838047391"
                  className="shrink-0 inline-flex items-center justify-center w-10 h-10 sm:w-11 sm:h-11 rounded-full border border-primary/30 bg-primary/10 text-primary hover:bg-primary hover:text-primary-foreground transition-colors"
                  aria-label="Call for assistance"
                >
                  <Phone className="w-4 h-4 sm:w-5 sm:h-5" />
                </a>
              </div>
            </form>

            <p className="text-center text-xs text-muted-foreground mt-6">
              © {new Date().getFullYear()} MNR Group · All rights reserved
            </p>
          </div>
        </div>
      </div>
    </div>
  );
}
