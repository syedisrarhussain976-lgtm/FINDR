import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { Bell, CheckCheck } from "lucide-react";
import { apiRequest } from "../services/api";

interface NotificationRow {
  id: string;
  type: string;
  title: string;
  message: string;
  action_url: string | null;
  read_at: string | null;
  created_at: string;
}

export function NotificationsPage() {
  const [notifications, setNotifications] = useState<NotificationRow[]>([]);
  const [unreadOnly, setUnreadOnly] = useState(false);

  const load = async () => {
    const res = await apiRequest<{ notifications: NotificationRow[] }>("/notifications");
    setNotifications(res.notifications);
  };

  useEffect(() => {
    void load();
  }, []);

  const markRead = async (id: string) => {
    await apiRequest(`/notifications/${id}/read`, { method: "PATCH" });
    setNotifications((prev) => prev.map((n) => (n.id === id ? { ...n, read_at: new Date().toISOString() } : n)));
    window.dispatchEvent(new Event("findr:notifications-updated"));
  };

  const markAll = async () => {
    await apiRequest("/notifications/read-all", { method: "PATCH" });
    setNotifications((prev) => prev.map((n) => ({ ...n, read_at: n.read_at || new Date().toISOString() })));
    window.dispatchEvent(new Event("findr:notifications-updated"));
  };

  const visible = unreadOnly ? notifications.filter((n) => !n.read_at) : notifications;

  return (
    <div className="mx-auto max-w-4xl space-y-6">
      <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-center">
        <div>
          <h1 className="text-2xl font-bold text-white">Notification Centre</h1>
          <p className="text-sm text-slate-400">Real-time investigation, verification, and handover alerts.</p>
        </div>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => setUnreadOnly((v) => !v)}
            className={`rounded-lg px-3 py-1.5 text-xs font-semibold ${
              unreadOnly ? "bg-blue-600 text-white" : "bg-slate-900 text-slate-300"
            }`}
          >
            Unread Only
          </button>
          <button
            type="button"
            onClick={markAll}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-700 bg-slate-900 px-3 py-1.5 text-xs font-semibold text-slate-200 hover:text-white"
          >
            <CheckCheck className="h-3.5 w-3.5" />
            Mark All Read
          </button>
        </div>
      </div>

      {visible.length === 0 ? (
        <div className="glass-card rounded-2xl p-10 text-center">
          <Bell className="mx-auto h-8 w-8 text-slate-600" />
          <p className="mt-2 text-sm text-slate-400">No notifications in this view.</p>
        </div>
      ) : (
        <div className="space-y-3">
          {visible.map((n) => (
            <div
              key={n.id}
              className={`glass-card flex flex-col justify-between gap-3 rounded-2xl p-4 sm:flex-row sm:items-center ${
                !n.read_at ? "border-blue-500/40" : "opacity-80"
              }`}
            >
              <div>
                <div className="flex items-center gap-2">
                  {!n.read_at && <span className="h-2 w-2 rounded-full bg-blue-500" />}
                  <h3 className="text-sm font-semibold text-white">{n.title}</h3>
                  <span className="font-mono text-[10px] text-slate-500">{n.type}</span>
                </div>
                <p className="mt-1 text-xs text-slate-300">{n.message}</p>
              </div>
              <div className="flex shrink-0 items-center gap-2">
                {n.action_url && (
                  <Link
                    to={n.action_url}
                    onClick={() => !n.read_at && markRead(n.id)}
                    className="rounded-lg bg-blue-600/20 px-3 py-1.5 text-xs font-semibold text-blue-300 hover:bg-blue-600/30"
                  >
                    Open
                  </Link>
                )}
                {!n.read_at && (
                  <button
                    type="button"
                    onClick={() => markRead(n.id)}
                    className="rounded-lg border border-slate-700 px-2.5 py-1.5 text-xs text-slate-400 hover:text-white"
                  >
                    Mark Read
                  </button>
                )}
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
