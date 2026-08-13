import { useCallback, useRef, useState } from "react";
import { AlertTriangle, Trash2, ShieldAlert } from "lucide-react";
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

export type ConfirmOptions = {
  title?: string;
  description?: string;
  /** Highlighted target (e.g. buyer name, PO no) shown as a chip */
  target?: string;
  confirmLabel?: string;
  cancelLabel?: string;
  /** small footnote line, e.g. "Recoverable from Recycle Bin" */
  note?: string;
};

const DEFAULTS: Required<Pick<ConfirmOptions, "title" | "confirmLabel" | "cancelLabel">> = {
  title: "Are you sure?",
  confirmLabel: "Delete",
  cancelLabel: "Cancel",
};

/**
 * Shared, card-styled delete confirmation.
 * Usage:
 *   const { confirm, dialog } = useConfirmDelete();
 *   if (!(await confirm({ title: "Delete this entry?" }))) return;
 *   ... render {dialog} once in the tree
 */
export function useConfirmDelete() {
  const [open, setOpen] = useState(false);
  const [opts, setOpts] = useState<ConfirmOptions>({});
  const resolver = useRef<((v: boolean) => void) | null>(null);

  const confirm = useCallback((options: ConfirmOptions = {}) => {
    setOpts(options);
    setOpen(true);
    return new Promise<boolean>((resolve) => {
      resolver.current = resolve;
    });
  }, []);

  const settle = useCallback((value: boolean) => {
    setOpen(false);
    resolver.current?.(value);
    resolver.current = null;
  }, []);

  const dialog = (
    <ConfirmDeleteDialog
      open={open}
      options={opts}
      onCancel={() => settle(false)}
      onConfirm={() => settle(true)}
    />
  );

  return { confirm, dialog };
}

export function ConfirmDeleteDialog({
  open,
  options,
  onCancel,
  onConfirm,
}: {
  open: boolean;
  options: ConfirmOptions;
  onCancel: () => void;
  onConfirm: () => void;
}) {
  const {
    title = DEFAULTS.title,
    description,
    target,
    confirmLabel = DEFAULTS.confirmLabel,
    cancelLabel = DEFAULTS.cancelLabel,
    note,
  } = options;

  return (
    <AlertDialog open={open} onOpenChange={(o) => !o && onCancel()}>
      <AlertDialogContent className="p-0 overflow-hidden rounded-2xl border-2 border-destructive/40 bg-card shadow-2xl ring-1 ring-destructive/10 max-w-sm sm:max-w-md">
        {/* Accent bar */}
        <div className="h-1.5 w-full bg-gradient-to-r from-destructive via-destructive/60 to-destructive/20" />

        <div className="relative px-5 pt-5 pb-4 bg-gradient-to-br from-destructive/10 via-card to-muted/40 flex items-start gap-3.5">
          <div
            aria-hidden
            className="pointer-events-none absolute -top-10 -left-6 h-28 w-28 rounded-full bg-destructive/20 blur-3xl"
          />
          <div className="relative shrink-0">
            <span className="absolute inset-0 rounded-full bg-destructive/25 blur-md" />
            <div className="relative w-12 h-12 rounded-full bg-gradient-to-br from-destructive/25 to-destructive/5 border-2 border-destructive/40 flex items-center justify-center shadow-inner">
              <AlertTriangle className="w-5 h-5 text-destructive" />
            </div>
          </div>
          <AlertDialogHeader className="relative space-y-1 text-left sm:text-left">
            <AlertDialogTitle className="text-base font-semibold leading-snug tracking-tight text-foreground">
              {title}
            </AlertDialogTitle>
            {description && (
              <AlertDialogDescription className="text-xs leading-relaxed text-muted-foreground">
                {description}
              </AlertDialogDescription>
            )}
          </AlertDialogHeader>
        </div>


        {(target || note) && (
          <div className="px-5 py-3 border-y border-destructive/20 bg-destructive/[0.04] space-y-2">
            {target && (
              <div className="flex items-center gap-2 flex-wrap">
                <span className="text-[10px] font-medium tracking-wide text-muted-foreground">
                  Target
                </span>
                <span className="inline-flex items-center gap-1.5 rounded-lg border border-destructive/30 bg-card px-2.5 py-1 text-xs font-semibold text-foreground shadow-sm">
                  <Trash2 className="w-3.5 h-3.5 text-destructive" />
                  {target}
                </span>
              </div>
            )}
            {note && (
              <p className="flex items-center gap-1.5 text-[11px] text-muted-foreground">
                <ShieldAlert className="w-3.5 h-3.5 text-destructive/70 shrink-0" />
                {note}
              </p>
            )}
          </div>
        )}

        <AlertDialogFooter className="px-5 py-4 border-t border-border bg-muted/20 flex-row justify-end gap-2">
          <AlertDialogCancel
            onClick={onCancel}
            className="h-auto rounded-lg border-border px-4 py-2 text-xs font-medium text-foreground hover:bg-muted mt-0"
          >
            {cancelLabel}
          </AlertDialogCancel>
          <AlertDialogAction
            onClick={onConfirm}
            className="h-auto rounded-lg border border-destructive/40 bg-destructive/10 px-4 py-2 text-xs font-semibold text-destructive hover:bg-destructive/20 shadow-sm"
          >
            {confirmLabel}
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}

export default ConfirmDeleteDialog;
