import React from "react";
import { BrowserRouter, Navigate, Route, Routes } from "react-router-dom";
import { AuthProvider, useAuth } from "./context/AuthContext";
import { DashboardLayout } from "./layouts/DashboardLayout";
import { AdminDashboardPage } from "./pages/AdminDashboardPage";
import { AdminMapEditorPage } from "./pages/AdminMapEditorPage";
import { AdminRegistryPage } from "./pages/AdminRegistryPage";
import { CampusMapPage } from "./pages/CampusMapPage";
import { DashboardOverviewPage } from "./pages/DashboardOverviewPage";
import { LandingPage } from "./pages/LandingPage";
import { LoginPage } from "./pages/LoginPage";
import { MatchDetailPage } from "./pages/MatchDetailPage";
import { MatchesPage } from "./pages/MatchesPage";
import { MyReportsPage } from "./pages/MyReportsPage";
import { NotificationsPage } from "./pages/NotificationsPage";
import { ProfilePage } from "./pages/ProfilePage";
import { RecoveryTrackerPage } from "./pages/RecoveryTrackerPage";
import { RegisterPage } from "./pages/RegisterPage";
import { ReportItemPage } from "./pages/ReportItemPage";
import { VerificationCentrePage } from "./pages/VerificationCentrePage";
import { VerifyOtpPage } from "./pages/VerifyOtpPage";

function ProtectedRoute({ children }: { children: React.ReactNode }) {
  const { user, loading } = useAuth();
  if (loading) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-[#070B14] text-sm text-slate-400">
        Verifying campus session...
      </div>
    );
  }
  if (!user) return <Navigate to="/login" replace />;
  return <>{children}</>;
}

function AdminRoute({ children }: { children: React.ReactNode }) {
  const { user, loading } = useAuth();
  if (loading) return null;
  if (!user) return <Navigate to="/login" replace />;
  if (user.role !== "ADMIN") return <Navigate to="/dashboard" replace />;
  return <>{children}</>;
}

export function App() {
  return (
    <AuthProvider>
      <BrowserRouter>
        <Routes>
          <Route path="/" element={<LandingPage />} />
          <Route path="/login" element={<LoginPage />} />
          <Route path="/register" element={<RegisterPage />} />
          <Route path="/verify-otp" element={<VerifyOtpPage />} />

          <Route
            element={
              <ProtectedRoute>
                <DashboardLayout />
              </ProtectedRoute>
            }
          >
            <Route path="/dashboard" element={<DashboardOverviewPage />} />
            <Route path="/report-lost" element={<ReportItemPage mode="LOST" />} />
            <Route path="/report-found" element={<ReportItemPage mode="FOUND" />} />
            <Route path="/my-reports" element={<MyReportsPage />} />
            <Route path="/matches" element={<MatchesPage />} />
            <Route path="/matches/:id" element={<MatchDetailPage />} />
            <Route path="/campus-map" element={<CampusMapPage />} />
            <Route path="/verification" element={<VerificationCentrePage />} />
            <Route path="/verification/:matchId" element={<VerificationCentrePage />} />
            <Route path="/recovery" element={<RecoveryTrackerPage />} />
            <Route path="/notifications" element={<NotificationsPage />} />
            <Route path="/profile" element={<ProfilePage />} />

            <Route
              path="/admin"
              element={
                <AdminRoute>
                  <AdminDashboardPage />
                </AdminRoute>
              }
            />
            <Route
              path="/admin/registry"
              element={
                <AdminRoute>
                  <AdminRegistryPage />
                </AdminRoute>
              }
            />
            <Route
              path="/admin/map-editor"
              element={
                <AdminRoute>
                  <AdminMapEditorPage />
                </AdminRoute>
              }
            />
          </Route>

          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
      </BrowserRouter>
    </AuthProvider>
  );
}

export default App;
