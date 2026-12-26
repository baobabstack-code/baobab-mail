import React from "react";
import { renderWithTheme, screen } from "@/test-utils/render";
import LandingPage from "../LandingPage";

describe("LandingPage", () => {
  it("renders a single hero heading with SaaS product positioning", () => {
    renderWithTheme(<LandingPage />);

    const h1s = screen.getAllByRole("heading", { level: 1 });
    expect(h1s).toHaveLength(1);
    expect(h1s[0]).toHaveTextContent(/transactional email/i);
    expect(screen.getAllByText(/developer email api/i).length).toBeGreaterThan(0);
  });

  it("does not show any Resend, FreeResend, or self-hosting references", () => {
    const { container } = renderWithTheme(<LandingPage />);
    for (const section of ["header", "main", "footer"]) {
      const el = container.querySelector(section);
      expect(el).not.toBeNull();
      expect(el!.textContent).not.toMatch(/freeresend|freesend|resend|self-host|self host/i);
    }
    container.querySelectorAll("a").forEach((a) => {
      expect(a.getAttribute("href") ?? "").not.toMatch(/eibrahim|x\.com|elitecoders|elitesaas|launch-kit|deployment-review/);
    });
  });

  it("keeps the features section anchor for the header nav", () => {
    const { container } = renderWithTheme(<LandingPage />);
    expect(container.querySelector("section#features")).not.toBeNull();
    expect(screen.getByRole("heading", { name: /everything you need/i })).toBeInTheDocument();
  });

  it("points the main calls to action at signup, pricing, login, and DNS checker", () => {
    const { container } = renderWithTheme(<LandingPage />);

    expect(screen.getByRole("link", { name: /start sending free/i })).toHaveAttribute("href", "/login?mode=signup");
    expect(screen.getByRole("link", { name: /see pricing/i })).toHaveAttribute("href", "/pricing");
    expect(screen.getByRole("link", { name: /^login$/i })).toHaveAttribute("href", "/login");
    expect(screen.getByRole("link", { name: /check a domain/i })).toHaveAttribute(
      "href",
      "/tools/email-dns-checker"
    );
    expect(container.querySelector("section#faq")).not.toBeNull();
    expect(screen.getByRole("heading", { name: /common questions/i })).toBeInTheDocument();
  });

  it("shows a copyable code sample", () => {
    renderWithTheme(<LandingPage />);
    expect(screen.getByRole("button", { name: /copy code/i })).toBeInTheDocument();
    expect(screen.getByText(/BAOBAB_MAIL_API_KEY/)).toBeInTheDocument();
    expect(screen.getByText(/new BaobabMail/)).toBeInTheDocument();
  });

  it("renders the interactive homepage live sandbox tabs", () => {
    const { container } = renderWithTheme(<LandingPage />);
    expect(container.querySelector("section#sandbox")).not.toBeNull();
    expect(screen.getByRole("tab", { name: /visual builder/i })).toBeInTheDocument();
    expect(screen.getByRole("tab", { name: /event automations/i })).toBeInTheDocument();
    expect(screen.getByRole("tab", { name: /live dns check/i })).toBeInTheDocument();
  });
});
