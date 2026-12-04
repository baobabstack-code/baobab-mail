import { render, type RenderOptions } from "@testing-library/react";
import { ToastProvider } from "@/components/ui/toast";
import { AuthProvider } from "@/contexts/AuthContext";

/** Render inside the app's ToastProvider for component tests. */
export function renderWithTheme(ui: React.ReactElement, options?: RenderOptions) {
  return render(ui, {
    wrapper: ({ children }) => (
      <ToastProvider>
        <AuthProvider>{children}</AuthProvider>
      </ToastProvider>
    ),
    ...options,
  });
}

export * from "@testing-library/react";
