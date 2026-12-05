/**
 * Non-blocking toasts, replacing `window.alert`.
 *
 * Same imperative approach as `confirmDelete`: no provider or context, so it
 * can be called from any handler. Toasts stack bottom-right, are announced to
 * screen readers (errors as `role="alert"`, successes as `role="status"`),
 * dismiss on their own and can be closed with the button.
 */
const REGION_ID = "lp-toast-region";

type ToastTone = "danger" | "success";

const ACCENT_CLASS: Record<ToastTone, string> = {
  danger: "border-l-danger",
  success: "border-l-success",
};
const DISMISS_MS: Record<ToastTone, number> = {
  danger: 6000,
  success: 4000,
};

function getRegion(): HTMLElement {
  let region = document.getElementById(REGION_ID);
  if (!region) {
    region = document.createElement("div");
    region.id = REGION_ID;
    region.className =
      "pointer-events-none fixed bottom-4 right-4 z-[1100] flex w-[calc(100%-2rem)] max-w-sm flex-col gap-2";
    document.body.append(region);
  }
  return region;
}

function showToast(message: string, tone: ToastTone): void {
  if (typeof document === "undefined") return;

  const toast = document.createElement("div");
  toast.setAttribute("role", tone === "danger" ? "alert" : "status");
  toast.className = `pointer-events-auto flex items-start gap-3 rounded-lg border border-line border-l-4 ${ACCENT_CLASS[tone]} bg-surface px-4 py-3 text-sm text-fg shadow-xl`;

  const text = document.createElement("p");
  text.className = "min-w-0 flex-1";
  text.textContent = message;

  const close = document.createElement("button");
  close.type = "button";
  close.setAttribute("aria-label", "Dismiss notification");
  close.className = "shrink-0 rounded px-1 text-ink-soft hover:text-fg";
  close.textContent = "×";

  let timer = 0;
  const dismiss = () => {
    window.clearTimeout(timer);
    toast.remove();
  };
  close.addEventListener("click", dismiss);
  timer = window.setTimeout(dismiss, DISMISS_MS[tone]);

  toast.append(text, close);
  getRegion().append(toast);
}

export function notifyError(message: string): void {
  showToast(message, "danger");
}

export function notifySuccess(message: string): void {
  showToast(message, "success");
}
