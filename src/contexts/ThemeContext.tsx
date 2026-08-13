import {
  createContext,
  useContext,
  useEffect,
  useState,
  ReactNode,
} from "react";

export type ThemeKey =
  | "enterprise"
  | "midnight"
  | "ocean"
  | "light"
  | "forest"
  | "sunset"
  | "crimson"
  | "graphite"
  | "violet"
  | "emerald"
  | "sand"
  | "nordic";

export interface ThemeMeta {
  key: ThemeKey;
  label: string;
  swatch: string[]; // hex swatches for preview
  light?: boolean;
}

export const THEMES: ThemeMeta[] = [
  {
    key: "enterprise",
    label: "Dark Enterprise",
    swatch: ["#0f1720", "#1a2330", "#f97316", "#22d3ee"],
  },
  {
    key: "midnight",
    label: "Midnight Indigo",
    swatch: ["#0a0a1a", "#141432", "#4f46e5", "#a78bfa"],
  },
  {
    key: "ocean",
    label: "Ocean Deep",
    swatch: ["#0c2340", "#1a4a6e", "#2d8a9e", "#5cbdb9"],
  },
  {
    key: "light",
    label: "Paper Light",
    swatch: ["#f7f7f5", "#e8e4dd", "#111827", "#2563eb"],
    light: true,
  },
  {
    key: "forest",
    label: "Forest Night",
    swatch: ["#0b1a12", "#12291d", "#22c55e", "#84cc16"],
  },
  {
    key: "sunset",
    label: "Sunset Ember",
    swatch: ["#1c1013", "#2b171c", "#fb7185", "#fbbf24"],
  },
  {
    key: "crimson",
    label: "Crimson Steel",
    swatch: ["#150d0f", "#241417", "#dc2626", "#f59e0b"],
  },
  {
    key: "graphite",
    label: "Graphite Mono",
    swatch: ["#0d0d0d", "#1a1a1a", "#e5e5e5", "#9ca3af"],
  },
  {
    key: "violet",
    label: "Neon Violet",
    swatch: ["#120a1f", "#1e1233", "#a855f7", "#22d3ee"],
  },
  {
    key: "emerald",
    label: "Emerald Teal",
    swatch: ["#04201d", "#08322e", "#10b981", "#38bdf8"],
  },
  {
    key: "sand",
    label: "Warm Sand",
    swatch: ["#fbf7f0", "#efe6d8", "#b45309", "#0f766e"],
    light: true,
  },
  {
    key: "nordic",
    label: "Nordic Frost",
    swatch: ["#f4f8fb", "#e2ecf4", "#0f4c81", "#4fa3d1"],
    light: true,
  },
];

interface ThemeCtx {
  theme: ThemeKey;
  setTheme: (t: ThemeKey) => void;
}
const Ctx = createContext<ThemeCtx | undefined>(undefined);
const KEY = "mnr_theme";

export function ThemeProvider({ children }: { children: ReactNode }) {
  const [theme, setThemeState] = useState<ThemeKey>(() => {
    const v = (typeof localStorage !== "undefined" &&
      localStorage.getItem(KEY)) as ThemeKey | null;
    return v && THEMES.some((t) => t.key === v) ? v : "light";
  });

  useEffect(() => {
    const root = document.documentElement;
    root.setAttribute("data-theme", theme);
    const isLight = THEMES.find((t) => t.key === theme)?.light;
    // keep .dark class for Tailwind darkMode='class' consistency
    if (isLight) root.classList.remove("dark");
    else root.classList.add("dark");
  }, [theme]);

  const setTheme = (t: ThemeKey) => {
    setThemeState(t);
    try {
      localStorage.setItem(KEY, t);
    } catch {}
  };

  return <Ctx.Provider value={{ theme, setTheme }}>{children}</Ctx.Provider>;
}

export function useTheme() {
  const c = useContext(Ctx);
  if (!c) throw new Error("useTheme must be inside ThemeProvider");
  return c;
}
