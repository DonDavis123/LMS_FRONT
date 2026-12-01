/** Date + 12-hour time in Indian Standard Time, whatever the browser's time zone is. */
export function formatIst(value?: string | null): string {
  if (!value) return "";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return value;
  try {
    return `${date.toLocaleString("en-US", {
      timeZone: "Asia/Kolkata",
      year: "numeric",
      month: "short",
      day: "numeric",
      hour: "numeric",
      minute: "2-digit",
      hour12: true,
    })} IST`;
  } catch {
    return value;
  }
}
