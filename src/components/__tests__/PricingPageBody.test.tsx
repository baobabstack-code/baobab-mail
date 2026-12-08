import React from "react";
import userEvent from "@testing-library/user-event";
import { renderWithTheme, screen } from "@/test-utils/render";
import PricingPageBody from "../PricingPageBody";

describe("PricingPageBody (SaaS)", () => {
  it("renders SaaS pricing tiers and switches between Transactional and Marketing", async () => {
    const user = userEvent.setup();
    renderWithTheme(<PricingPageBody />);

    expect(screen.getByRole("heading", { level: 1, name: /start for free/i })).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "Free" })).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "Pro" })).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "Scale" })).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "Enterprise" })).toBeInTheDocument();
    expect(screen.getByText("$15")).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: /marketing & broadcasts/i }));
    expect(screen.getByText("$29")).toBeInTheDocument();
    expect(screen.getByText(/up to 25,000 contacts/i)).toBeInTheDocument();
  });

  it("renders competitor comparison table excluding AWS", () => {
    renderWithTheme(<PricingPageBody />);
    const table = screen.getByRole("table", { name: /baobab mail vs major email platforms/i });
    expect(table).toBeInTheDocument();
    expect(table.textContent).toContain("Postmark");
    expect(table.textContent).toContain("Mailgun");
    expect(table.textContent).toContain("SendGrid");
    expect(table.textContent).toContain("Loops");
    expect(table.textContent).not.toMatch(/\bAWS\b|Amazon SES/i);
  });

  it("contains no self-hosting, waitlist, or Resend copy", () => {
    const { container } = renderWithTheme(<PricingPageBody />);
    expect(container.textContent).not.toMatch(/self-host|self host|waitlist|freeresend|freesend|resend/i);
  });
});
