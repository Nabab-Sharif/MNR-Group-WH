import { Phone } from "lucide-react";

export default function WebAppAssistance() {
  return (
    <div className="fixed bottom-3 right-3 z-50 flex flex-col items-end gap-1.5 max-w-[260px]">
      <a
        href="tel:01838047391"
        aria-label="Call Web App Assistance 01838047391"
        className="block rounded-xl border border-cyan-400/60 bg-black/60 backdrop-blur-sm p-3 sm:p-4 shadow-[0_0_18px_rgba(34,211,238,0.18)] hover:shadow-[0_0_24px_rgba(34,211,238,0.26)] transition-shadow"
      >
        <p className="text-sm sm:text-base font-semibold text-cyan-400">
          Web App Assistance:{" "}
          <span className="text-cyan-300">Nabab Sharif</span>
        </p>
        <div className="mt-1.5 inline-flex items-center gap-1.5 text-xs sm:text-sm text-cyan-400/80 hover:text-cyan-300 transition-colors">
          <Phone className="w-3.5 h-3.5 sm:w-4 sm:h-4" />
          <span>(01838047391)</span>
        </div>
        <p className="text-[10px] sm:text-xs text-cyan-100/50 mt-1">
          Need an Access ID? Contact for help.
        </p>
      </a>
      <p className="text-[10px] sm:text-xs text-muted-foreground px-1">
        © {new Date().getFullYear()} MNR Group · All rights reserved
      </p>
    </div>
  );
}
