"use client";

import { ThemeProvider } from "@/contexts/ThemeContext";
import { AuthProvider } from "@/contexts/AuthContext";
import { TourProvider } from "@/contexts/TourContext";
import { ToastProvider } from "@/components/ui/toast";
import AdminQuickAccess from "@/components/admin/AdminQuickAccess";
import MaintenanceBanner from "@/components/ui/MaintenanceBanner";

export default function Providers({ children }: { children: React.ReactNode }) {
  return (
    <ThemeProvider>
      <ToastProvider>
        <AuthProvider>
          <AdminQuickAccess />
          <TourProvider>
            <div className="rs-app-root">
              <MaintenanceBanner />
              {children}
            </div>
          </TourProvider>
        </AuthProvider>
      </ToastProvider>
    </ThemeProvider>
  );
}
