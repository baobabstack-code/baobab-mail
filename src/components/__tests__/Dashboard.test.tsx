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
    getSuppressions: jest.fn().mockResolvedValue({ data: [] }),
    getBilling: jest.fn().mockResolvedValue({
      data: {
        usage: {
          plan: {
            id: "free",
            name: "Free",
            priceMonthly: 0,
            monthlyEmailLimit: 3000,
            dailyEmailLimit: 100,
            domainLimit: 1,
            contactLimit: 1000,
            logRetentionDays: 1,
          },
          subscriptionStatus: "active",
          currentPeriodEnd: null,
          hasStripeCustomer: false,
          emailsThisMonth: 12,
          emailsToday: 2,
          domainsCount: 1,
          contactsCount: 5,
          monthlyPercent: 1,
          dailyPercent: 2,
        },
        plans: [],
        stripeConfigured: false,
      },
    }),
    getInboxes: jest.fn().mockResolvedValue({ data: { inboxes: [], totalUnread: 0 } }),
    getInboxMessages: jest.fn().mockResolvedValue({ data: { messages: [] } }),
  },
}));

describe("Dashboard (Baobab Mail Console)", () => {
  it("renders all platform navigation items, switches views, toggles theme, and launches product tour", async () => {
    const user = userEvent.setup();
    renderWithTheme(<Dashboard />);

    const expectedNav = [
      "Dashboard",
      "Emails",
      "Inboxes",
      "Broadcasts",
      "Templates",
      "Audiences",
      "Domains",
      "Suppressions",
      "Logs",
      "Metrics",
      "Webhooks",
      "API Keys",
      "Settings",
    ];

    for (const label of expectedNav) {
      expect(screen.getAllByRole("button", { name: label }).length).toBeGreaterThan(0);
    }

    // Default root view is the live Overview Dashboard
    expect(await screen.findByRole("heading", { level: 1, name: /Good (morning|afternoon|evening), Baobab/i })).toBeInTheDocument();

    await user.click(screen.getAllByRole("button", { name: "Emails" })[0]);
    expect(await screen.findByRole("heading", { level: 1, name: "Emails" })).toBeInTheDocument();

    await user.click(screen.getAllByRole("button", { name: "Inboxes" })[0]);
    expect(await screen.findByRole("heading", { level: 1, name: "Inboxes" })).toBeInTheDocument();

    await user.click(screen.getAllByRole("button", { name: "Suppressions" })[0]);
    expect(await screen.findByRole("heading", { level: 1, name: "Suppressions" })).toBeInTheDocument();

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

    // Getting Started now lives inside Settings
    await user.click(screen.getByRole("tab", { name: "Getting Started" }));
    expect(await screen.findByRole("heading", { level: 1, name: "Getting Started" })).toBeInTheDocument();

    // Toggle light theme
    const themeBtn = screen.getByRole("button", { name: /switch to light theme/i });
    await user.click(themeBtn);
    expect(document.documentElement.dataset.theme).toBe("light");

    // Launch product tour and step through
    await user.click(screen.getByRole("button", { name: "Tour" }));
    expect(screen.getByRole("dialog", { name: /product tour/i })).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: /next/i }));
    expect(await screen.findByRole("heading", { level: 1, name: "Domains" })).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: /skip tour/i }));
    expect(screen.queryByRole("dialog", { name: /product tour/i })).not.toBeInTheDocument();
  });
});
