/** @jest-environment node */
import { isDisposableEmail, evaluateReputationHealth } from "../reputation-guard";

describe("Reputation & Abuse Guardrails", () => {
  it("blocks disposable throwaway email domains and subdomains while allowing normal domains", () => {
    expect(isDisposableEmail("spammer@mailinator.com")).toBe(true);
    expect(isDisposableEmail("test@sub.yopmail.com")).toBe(true);
    expect(isDisposableEmail("bot@10minutemail.com")).toBe(true);
    expect(isDisposableEmail("founder@baobabmail.dev")).toBe(false);
    expect(isDisposableEmail("nyasha@baobabstack.co.zw")).toBe(false);
    expect(isDisposableEmail("user@gmail.com")).toBe(false);
  });

  it("allows small send volumes below the minimum sample size", () => {
    const res = evaluateReputationHealth(10, 2, 0);
    expect(res.healthy).toBe(true);
    expect(res.bounceRatePct).toBe(20);
  });

  it("pauses sending when 30-day bounce rate exceeds 5%", () => {
    const healthy = evaluateReputationHealth(100, 4, 0);
    expect(healthy.healthy).toBe(true);

    const unhealthy = evaluateReputationHealth(100, 6, 0);
    expect(unhealthy.healthy).toBe(false);
    expect(unhealthy.reason).toMatch(/bounce rate/i);
  });

  it("pauses sending when 30-day complaint rate exceeds 0.1%", () => {
    const healthy = evaluateReputationHealth(1000, 10, 1);
    expect(healthy.healthy).toBe(true);

    const unhealthy = evaluateReputationHealth(500, 2, 1);
    expect(unhealthy.healthy).toBe(false);
    expect(unhealthy.reason).toMatch(/complaint rate/i);
  });
});
