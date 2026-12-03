import type { Notification } from "@/features/notifications/types/notification.types";

/**
 * What clicking a notification should do.
 *
 * The backend identifies a notification's subject by its flat foreign keys,
 * not by a dedicated "kind" field: task notifications (and reminders tied to
 * a task) carry `task_id`, meeting ones carry `meeting_id`. A REMINDER with
 * neither is a custom reminder the user created themselves.
 */
export type NotificationTarget =
  | { kind: "task"; href: string }
  | { kind: "meeting"; href: string }
  | { kind: "lead_import"; href: string }
  | { kind: "whatsapp_inbox"; href: string }
  | { kind: "custom" };

export function getNotificationTarget(notification: Notification): NotificationTarget {
  // A WhatsApp sync found new leads: they wait in the WhatsApp inbox.
  if (notification.notification_type === "WHATSAPP_NEW_LEADS") {
    return { kind: "whatsapp_inbox", href: "/dashboard/whatsapp" };
  }
  if (notification.task_id) {
    return { kind: "task", href: `/dashboard/tasks/${encodeURIComponent(notification.task_id)}` };
  }
  if (notification.meeting_id) {
    return { kind: "meeting", href: `/dashboard/meetings/${encodeURIComponent(notification.meeting_id)}` };
  }
  if (notification.lead_import_job_id) {
    return { kind: "lead_import", href: `/dashboard/leads/import/${encodeURIComponent(notification.lead_import_job_id)}/report` };
  }
  return { kind: "custom" };
}
