"use client";

import { ThemeProvider } from "@/contexts/ThemeContext";
import { AuthProvider } from "@/contexts/AuthContext";
import { TourProvider } from "@/contexts/TourContext";
import { ToastProvider } from "@/components/ui/toast";

export default function Providers({ children }: { children: React.ReactNode }) {
  return (
    <ThemeProvider>
      <ToastProvider>
        <AuthProvider>
          <TourProvider>
            <div className="rs-app-root">{children}</div>
          </TourProvider>
        </AuthProvider>
      </ToastProvider>
    </ThemeProvider>
  );
}
