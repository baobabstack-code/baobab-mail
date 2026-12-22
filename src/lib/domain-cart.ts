export const CART_STORAGE_KEY = "baobab-domain-cart-v1";
export const CART_CHANGED_EVENT = "baobab-domain-cart-changed";

export interface DomainCartItem {
  domainName: string;
  tld: string;
  years: number;
  registerPrice: number;
  renewPrice: number;
  isPremium: boolean;
  minYears: number;
  maxYears: number;
}

export function calcDomainCartItemTotal(item: DomainCartItem): number {
  if (item.years <= 1) return item.registerPrice;
  return Math.round((item.registerPrice + item.renewPrice * (item.years - 1)) * 100) / 100;
}

export function calcDomainCartSubtotal(items: DomainCartItem[]): number {
  return Math.round(items.reduce((sum, item) => sum + calcDomainCartItemTotal(item), 0) * 100) / 100;
}

function isValidCartItem(value: unknown): value is DomainCartItem {
  if (!value || typeof value !== "object") return false;
  const v = value as Record<string, unknown>;
  return (
    typeof v.domainName === "string" &&
    v.domainName.length > 0 &&
    typeof v.tld === "string" &&
    typeof v.years === "number" &&
    Number.isFinite(v.years) &&
    typeof v.registerPrice === "number" &&
    Number.isFinite(v.registerPrice) &&
    typeof v.renewPrice === "number" &&
    Number.isFinite(v.renewPrice)
  );
}

export function readDomainCart(): DomainCartItem[] {
  if (typeof window === "undefined") return [];
  try {
    const saved = window.localStorage.getItem(CART_STORAGE_KEY);
    if (!saved) return [];
    const parsed: unknown = JSON.parse(saved);
    if (!Array.isArray(parsed)) return [];
    return parsed.filter(isValidCartItem);
  } catch {
    return [];
  }
}

export function writeDomainCart(items: DomainCartItem[]): void {
  if (typeof window === "undefined") return;
  try {
    if (items.length === 0) {
      window.localStorage.removeItem(CART_STORAGE_KEY);
    } else {
      window.localStorage.setItem(CART_STORAGE_KEY, JSON.stringify(items));
    }
    window.dispatchEvent(new Event(CART_CHANGED_EVENT));
  } catch {
    // Ignore storage failures (e.g. private browsing quota errors)
  }
}

export function subscribeDomainCart(listener: (items: DomainCartItem[]) => void): () => void {
  if (typeof window === "undefined") return () => {};

  const handleLocalChange = () => listener(readDomainCart());
  const handleStorage = (event: StorageEvent) => {
    if (event.key === null || event.key === CART_STORAGE_KEY) {
      listener(readDomainCart());
    }
  };

  window.addEventListener(CART_CHANGED_EVENT, handleLocalChange);
  window.addEventListener("storage", handleStorage);

  return () => {
    window.removeEventListener(CART_CHANGED_EVENT, handleLocalChange);
    window.removeEventListener("storage", handleStorage);
  };
}
