/** @jest-environment jsdom */
import {
  CART_STORAGE_KEY,
  calcDomainCartItemTotal,
  calcDomainCartSubtotal,
  readDomainCart,
  subscribeDomainCart,
  writeDomainCart,
  type DomainCartItem,
} from "../domain-cart";

const sampleCom: DomainCartItem = {
  domainName: "acme.com",
  tld: ".com",
  years: 1,
  registerPrice: 13.49,
  renewPrice: 14.49,
  isPremium: false,
  minYears: 1,
  maxYears: 5,
};

const sampleIo: DomainCartItem = {
  domainName: "acme.io",
  tld: ".io",
  years: 3,
  registerPrice: 49.49,
  renewPrice: 52.0,
  isPremium: false,
  minYears: 1,
  maxYears: 5,
};

describe("domain-cart utility", () => {
  beforeEach(() => {
    window.localStorage.clear();
  });

  it("calculates single-year and multi-year item totals and subtotal", () => {
    expect(calcDomainCartItemTotal(sampleCom)).toBe(13.49);
    // 49.49 + 52.0 * 2 = 153.49
    expect(calcDomainCartItemTotal(sampleIo)).toBe(153.49);
    expect(calcDomainCartSubtotal([sampleCom, sampleIo])).toBe(166.98);
  });

  it("persists and restores cart items across localStorage reads", () => {
    writeDomainCart([sampleCom, sampleIo]);
    expect(window.localStorage.getItem(CART_STORAGE_KEY)).toBeTruthy();
    expect(readDomainCart()).toEqual([sampleCom, sampleIo]);
  });

  it("notifies subscribers on write and stops notifying after unsubscribe", () => {
    const listener = jest.fn();
    const unsub = subscribeDomainCart(listener);

    writeDomainCart([sampleCom]);
    expect(listener).toHaveBeenCalledTimes(1);
    expect(listener).toHaveBeenCalledWith([sampleCom]);

    writeDomainCart([]);
    expect(listener).toHaveBeenCalledTimes(2);
    expect(listener).toHaveBeenCalledWith([]);
    expect(window.localStorage.getItem(CART_STORAGE_KEY)).toBeNull();

    unsub();
    writeDomainCart([sampleIo]);
    expect(listener).toHaveBeenCalledTimes(2);
  });

  it("handles corrupt JSON or invalid shapes in localStorage gracefully", () => {
    window.localStorage.setItem(CART_STORAGE_KEY, "{not-json");
    expect(readDomainCart()).toEqual([]);

    window.localStorage.setItem(CART_STORAGE_KEY, JSON.stringify([{ bad: true }, sampleCom]));
    expect(readDomainCart()).toEqual([sampleCom]);
  });
});
