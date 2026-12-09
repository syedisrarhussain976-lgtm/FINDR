import { useEffect, useState } from "react";
import { Link, NavLink, Outlet, useLocation, useNavigate } from "react-router-dom";
import {
  Bell,
  Compass,
  FileSearch,
  FolderKanban,
  LayoutDashboard,
  LogOut,
  MapPin,
  Menu,
  PackageCheck,
  PlusCircle,
  SearchCheck,
  ShieldAlert,
  ShieldCheck,
  UserCircle2,
  X,
} from "lucide-react";
import { useAuth } from "../context/AuthContext";
import { apiRequest } from "../services/api";
import { AuroraVerifiedBadge, BrandLogo } from "../components/Badges";

export function DashboardLayout() {
  const { user, logout } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const [mobileOpen, setMobileOpen] = useState(false);
  const [unreadCount, setUnreadCount] = useState(0);

  useEffect(() => {
    const fetchUnread = () => {
      apiRequest<{ unreadCount: number }>("/notifications")
        .then((res) => setUnreadCount(res.unreadCount))
        .catch(() => {});
    };
    fetchUnread();
    window.addEventListener("findr:notifications-updated", fetchUnread);
    return () => window.removeEventListener("findr:notifications-updated", fetchUnread);
  }, [location.pathname]);

  const navItems = [
    { to: "/dashboard", label: "Overview", icon: LayoutDashboard },
    { to: "/report-lost", label: "Report Lost", icon: SearchCheck },
    { to: "/report-found", label: "Report Found", icon: PlusCircle },
    { to: "/my-reports", label: "Campus Reports", icon: FolderKanban },
    { to: "/matches", label: "AI Matches", icon: FileSearch },
    { to: "/campus-map", label: "Campus Map", icon: MapPin },
    { to: "/verification", label: "Verification Centre", icon: ShieldCheck },
    { to: "/recovery", label: "Recovery Tracker", icon: PackageCheck },
    { to: "/notifications", label: "Notifications", icon: Bell, badge: unreadCount },
    { to: "/profile", label: "My Profile", icon: UserCircle2 },
  ];

  if (user?.role === "ADMIN") {
    navItems.push({ to: "/admin", label: "Admin Panel", icon: ShieldAlert });
  }

  const handleSignOut = async () => {
    await logout();
    navigate("/login");
  };

  const sidebarContent = (
    <div className="flex h-full flex-col justify-between bg-[#090E1A] p-4">
      <div className="space-y-6">
        <div className="flex items-center justify-between px-1">
          <Link to="/dashboard" onClick={() => setMobileOpen(false)}>
            <BrandLogo />
          </Link>
          <button
            type="button"
            onClick={() => setMobileOpen(false)}
            className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-800 lg:hidden"
            aria-label="Close navigation"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="grid grid-cols-2 gap-2">
          <Link
            to="/report-lost"
            onClick={() => setMobileOpen(false)}
            className="flex items-center justify-center gap-1.5 rounded-lg bg-blue-600 px-2.5 py-2 text-xs font-semibold text-white transition hover:bg-blue-500"
          >
            <SearchCheck className="h-3.5 w-3.5" />
            Lost
          </Link>
          <Link
            to="/report-found"
            onClick={() => setMobileOpen(false)}
            className="flex items-center justify-center gap-1.5 rounded-lg bg-violet-600/90 px-2.5 py-2 text-xs font-semibold text-white transition hover:bg-violet-500"
          >
            <Compass className="h-3.5 w-3.5" />
            Found
          </Link>
        </div>

        <nav className="space-y-1">
          {navItems.map((item) => {
            const Icon = item.icon;
            return (
              <NavLink
                key={item.to}
                to={item.to}
                onClick={() => setMobileOpen(false)}
                className={({ isActive }) =>
                  `flex items-center justify-between rounded-lg px-3 py-2 text-sm font-medium transition ${
                    isActive
                      ? "bg-blue-600/15 text-blue-300 ring-1 ring-blue-500/30"
                      : "text-slate-400 hover:bg-slate-800/60 hover:text-slate-100"
                  }`
                }
              >
                <span className="flex items-center gap-2.5">
                  <Icon className="h-4 w-4" />
                  {item.label}
                </span>
                {item.badge ? (
                  <span className="rounded-full bg-blue-600 px-1.5 py-0.5 text-[10px] font-bold text-white">
                    {item.badge}
                  </span>
                ) : null}
              </NavLink>
            );
          })}
        </nav>
      </div>

      <div className="space-y-3 border-t border-slate-800/80 pt-4">
        <div className="rounded-xl bg-slate-900/70 p-3 ring-1 ring-slate-800">
          <p className="truncate text-sm font-semibold text-white">{user?.fullName}</p>
          <p className="truncate text-xs text-slate-400">
            {user?.institutionalEmail || `${user?.userCategory || "CAMPUS"} • ${user?.accessCode || "Aurora"}`}
          </p>
          <div className="mt-2 flex flex-wrap items-center gap-2">
            {user?.auroraVerified ? (
              <AuroraVerifiedBadge />
            ) : (
              <span className="rounded-full bg-violet-500/15 px-2.5 py-0.5 text-[11px] font-semibold text-violet-300 ring-1 ring-violet-500/30">
                {user?.userCategory || "CAMPUS"}
              </span>
            )}
          </div>
        </div>

        <button
          type="button"
          onClick={handleSignOut}
          className="flex w-full items-center justify-center gap-2 rounded-lg border border-slate-800 bg-slate-900/50 px-3 py-2 text-xs font-medium text-slate-300 transition hover:bg-slate-800 hover:text-white"
        >
          <LogOut className="h-3.5 w-3.5" />
          Sign Out
        </button>
      </div>
    </div>
  );

  return (
    <div className="flex min-h-screen bg-[#070B14] text-slate-100">
      {/* Desktop Sidebar */}
      <aside className="hidden w-64 shrink-0 border-r border-slate-800/80 lg:block">
        <div className="sticky top-0 h-screen overflow-y-auto">{sidebarContent}</div>
      </aside>

      {/* Mobile Drawer */}
      {mobileOpen && (
        <div className="fixed inset-0 z-50 flex lg:hidden">
          <div className="fixed inset-0 bg-black/70 backdrop-blur-sm" onClick={() => setMobileOpen(false)} />
          <div className="relative z-10 w-72 max-w-[85vw] border-r border-slate-800">{sidebarContent}</div>
        </div>
      )}

      {/* Main Content */}
      <div className="flex min-w-0 flex-1 flex-col">
        <header className="sticky top-0 z-30 flex items-center justify-between border-b border-slate-800/80 bg-[#070B14]/85 px-4 py-3 backdrop-blur-md lg:px-8">
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={() => setMobileOpen(true)}
              className="rounded-lg p-1.5 text-slate-300 hover:bg-slate-800 lg:hidden"
              aria-label="Open menu"
            >
              <Menu className="h-5 w-5" />
            </button>
            <div className="hidden sm:block">
              <p className="text-xs font-medium uppercase tracking-wider text-slate-400">
                Aurora University • Bhongir Campus
              </p>
            </div>
          </div>

          <div className="flex items-center gap-3">
            {user?.role === "ADMIN" && (
              <Link
                to="/admin"
                className="rounded-lg bg-violet-600/20 px-2.5 py-1 text-xs font-semibold text-violet-300 ring-1 ring-violet-500/30 hover:bg-violet-600/30"
              >
                Admin Console
              </Link>
            )}
            <Link
              to="/notifications"
              className="relative rounded-lg border border-slate-800 bg-slate-900/70 p-2 text-slate-300 hover:text-white"
              aria-label="Notifications"
            >
              <Bell className="h-4 w-4" />
              {unreadCount > 0 && (
                <span className="absolute -right-1 -top-1 flex h-4 w-4 items-center justify-center rounded-full bg-blue-600 text-[10px] font-bold text-white">
                  {unreadCount}
                </span>
              )}
            </Link>
          </div>
        </header>

        <main className="mx-auto w-full max-w-7xl flex-1 p-4 sm:p-6 lg:p-8">
          <Outlet />
        </main>
      </div>
    </div>
  );
}
