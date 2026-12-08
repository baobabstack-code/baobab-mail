/** @jest-environment node */
import { calculateVariableEmailCost, computePlanEconomics, FIXED_INFRA_STACK, VARIABLE_RATES } from "../operating-costs";
import { PLANS } from "../plans";

describe("Operating Costs & Plan Unit Economics", () => {
  it("calculates AWS SES outbound & inbound variable costs accurately with 1,000 free inbound/mo", () => {
    const low = calculateVariableEmailCost(5000, 500);
    expect(low.outboundCostUsd).toBeCloseTo(0.515, 3);
    expect(low.inboundCostUsd).toBe(0);
    expect(low.variableCostUsd).toBeCloseTo(0.515, 3);

    const high = calculateVariableEmailCost(75000, 5000);
    expect(high.outboundCostUsd).toBeCloseTo(7.725, 3);
    // 4,000 billable inbound emails after 1,000 free
    expect(high.inboundCostUsd).toBeCloseTo(0.404, 3);
    expect(high.variableCostUsd).toBeCloseTo(8.129, 3);
  });

  it("keeps Pro ($15/75k) and Scale ($49/250k) profitable even at 100% max quota utilization", () => {
    expect(PLANS.free.monthlyEmailLimit).toBe(3500);
    expect(PLANS.pro.priceMonthly).toBe(15);
    expect(PLANS.pro.monthlyEmailLimit).toBe(75000);
    expect(PLANS.scale.priceMonthly).toBe(49);
    expect(PLANS.scale.monthlyEmailLimit).toBe(250000);

    const econ = computePlanEconomics(0.35);
    const pro = econ.find((p) => p.id === "pro")!;
    const scale = econ.find((p) => p.id === "scale")!;

    expect(pro.floorGrossMarginPct).toBeGreaterThan(45);
    expect(pro.typicalGrossMarginPct).toBeGreaterThan(80);
    expect(scale.floorGrossMarginPct).toBeGreaterThan(45);
    expect(scale.typicalGrossMarginPct).toBeGreaterThan(80);
  });

  it("defines a lean fixed infrastructure stack and positive variable rates", () => {
    expect(FIXED_INFRA_STACK.length).toBeGreaterThanOrEqual(3);
    expect(VARIABLE_RATES.outboundPer1kUsd).toBeGreaterThan(0);
  });
});
