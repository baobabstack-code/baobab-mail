import userEvent from "@testing-library/user-event";
import { renderWithTheme, screen } from "@/test-utils/render";
import Dashboard from "../Dashboard";

jest.mock("@/contexts/AuthContext", () => ({
  AuthProvider: ({ children }: { children: React.ReactNode }) => <>{children}</>,
  useAuth: () => ({
    user: { id: "u1", email: "dev@baobabstack.co.zw", name: "Baobab Dev" },
    loading: false,
    login: jest.fn(),
    register: jest.fn(),
    refreshUser: jest.fn(),
    logout: jest.fn(),
  }),
}));

jest.mock("@/lib/api", () => ({
  api: {
    getProvider: jest.fn().mockResolvedValue({ data: { name: "brevo", label: "Brevo", smtpMode: "shared" } }),
    getDomains: jest.fn().mockResolvedValue({ data: { domains: [] } }),
    getTemplates: jest.fn().mockResolvedValue({ data: [] }),
    getEmailLogs: jest.fn().mockResolvedValue({ data: { emails: [], pagination: { page: 1, limit: 25, total: 0, totalPages: 0 } } }),
    getBroadcasts: jest.fn().mockResolvedValue({ data: [] }),
    getAudiences: jest.fn().mockResolvedValue({ data: [] }),
    getApiLogs: jest.fn().mockResolvedValue({ data: { logs: [], pagination: { page: 1, limit: 50, total: 0, totalPages: 0 } } }),
    getMetrics: jest.fn().mockResolvedValue({
      data: {
        range: "7d",
        summary: { total: 0, sent: 0, delivered: 0, bounced: 0, complained: 0, failed: 0, scheduled: 0, opened: 0, clicked: 0, deliveryRate: 0, bounceRate: 0, complaintRate: 0, openRate: 0, clickRate: 0 },
        series: [],
        byDomain: [],
      },
    }),
    getWebhooks: jest.fn().mockResolvedValue({ data: [] }),
    getApiKeys: jest.fn().mockResolvedValue({ data: { apiKeys: [] } }),
    getTeamMembers: jest.fn().mockResolvedValue({ data: { members: [] } }),
  },
}));

describe("Dashboard (Resend-style Console)", () => {
  it("renders all 10 Resend platform navigation items and switches views", async () => {
    const user = userEvent.setup();
    renderWithTheme(<Dashboard />);

    const expectedNav = [
      "Emails",
      "Broadcasts",
      "Templates",
      "Audiences",
      "Domains",
      "Logs",
      "Metrics",
      "Webhooks",
      "API Keys",
      "Settings",
    ];

    for (const label of expectedNav) {
      expect(screen.getAllByRole("button", { name: label }).length).toBeGreaterThan(0);
    }

    expect(await screen.findByRole("heading", { level: 1, name: "Emails" })).toBeInTheDocument();

    await user.click(screen.getAllByRole("button", { name: "Broadcasts" })[0]);
    expect(await screen.findByRole("heading", { level: 1, name: "Broadcasts" })).toBeInTheDocument();

    await user.click(screen.getAllByRole("button", { name: "Templates" })[0]);
    expect(await screen.findByRole("heading", { level: 1, name: "Templates" })).toBeInTheDocument();

    await user.click(screen.getAllByRole("button", { name: "Audiences" })[0]);
    expect(await screen.findByRole("heading", { level: 1, name: "Audiences" })).toBeInTheDocument();

    await user.click(screen.getAllByRole("button", { name: "Webhooks" })[0]);
    expect(await screen.findByRole("heading", { level: 1, name: "Webhooks" })).toBeInTheDocument();

    await user.click(screen.getAllByRole("button", { name: "Metrics" })[0]);
    expect(await screen.findByRole("heading", { level: 1, name: "Metrics" })).toBeInTheDocument();

    await user.click(screen.getAllByRole("button", { name: "Logs" })[0]);
    expect(await screen.findByRole("heading", { level: 1, name: "Logs" })).toBeInTheDocument();

    await user.click(screen.getAllByRole("button", { name: "API Keys" })[0]);
    expect(await screen.findByRole("heading", { level: 1, name: "API Keys" })).toBeInTheDocument();

    await user.click(screen.getAllByRole("button", { name: "Settings" })[0]);
    expect(await screen.findByRole("heading", { level: 1, name: "Settings" })).toBeInTheDocument();
  });
});
