/** @jest-environment node */
import {
  TEMPLATE_BLUEPRINTS,
  buildBrandedTemplate,
  inferBrandNameFromDomain,
  normalizeBrandProfile,
  type BrandTheme,
} from "../brand-templates";
import { extractBrandFromWebsite } from "../brand-extractor";
import { parseCsvObjects, parseSimpleList } from "../bulk-csv";

describe("Brand Templates & Website Brand Scanner", () => {
  const originalFetch = global.fetch;

  afterEach(() => {
    global.fetch = originalFetch;
    jest.restoreAllMocks();
  });

  it("infers clean brand names and normalizes profiles", () => {
    expect(inferBrandNameFromDomain("pianolingo.online")).toBe("Pianolingo");
    expect(inferBrandNameFromDomain("baobab-stack.co.zw")).toBe("Baobab Stack");

    const profile = normalizeBrandProfile("pianolingo.online", {
      brand_name: "PianoLingo",
      primary_color: "#6366F1",
      theme: "dark",
    });
    expect(profile.brand_name).toBe("PianoLingo");
    expect(profile.primary_color).toBe("#6366f1");
    expect(profile.background_color).toBe("#09090b");
    expect(profile.sender_email).toBe("hello@pianolingo.online");
  });

  it("extracts brand name, description, logo, colors, and theme from live HTML", async () => {
    const fakeHtml = `<!doctype html>
      <html class="dark">
        <head>
          <title>PianoLingo | Interactive Piano Lessons</title>
          <meta name="description" content="Learn piano chords, scales, and songs online with interactive feedback." />
          <meta name="theme-color" content="#7c3aed" />
          <link rel="apple-touch-icon" href="/brand-icon.png" />
          <style>:root { --brand-primary: #7c3aed; --brand-accent: #10b981; }</style>
        </head>
        <body><h1>PianoLingo</h1></body>
      </html>`;

    global.fetch = jest.fn().mockResolvedValue({
      ok: true,
      url: "https://pianolingo.online/",
      text: async () => fakeHtml,
    }) as unknown as typeof fetch;

    const { profile, scanned } = await extractBrandFromWebsite("pianolingo.online");
    expect(scanned).toBe(true);
    expect(profile.brand_name).toBe("PianoLingo");
    expect(profile.product_description).toContain("Learn piano chords");
    expect(profile.primary_color).toBe("#7c3aed");
    expect(profile.accent_color).toBe("#10b981");
    expect(profile.logo_url).toBe("https://pianolingo.online/brand-icon.png");
    expect(profile.theme).toBe("dark");
  });

  it("refuses private/invalid hostnames during website brand scan", async () => {
    const fetchSpy = jest.fn();
    global.fetch = fetchSpy as unknown as typeof fetch;

    const { scanned } = await extractBrandFromWebsite("127.0.0.1");
    expect(scanned).toBe(false);
    expect(fetchSpy).not.toHaveBeenCalled();
  });

  it("builds all 7 responsive branded templates across all 4 themes with variables and plain text", () => {
    const themes: BrandTheme[] = ["light", "dark", "minimal", "bold"];
    for (const theme of themes) {
      for (const bp of TEMPLATE_BLUEPRINTS) {
        const tpl = buildBrandedTemplate(
          "pianolingo.online",
          {
            brand_name: "PianoLingo",
            product_description: "Interactive piano lessons and ear training.",
            primary_color: "#6366f1",
            accent_color: "#10b981",
            theme,
          },
          bp.key
        );

        expect(tpl.alias).toBe(`pianolingo-online-${bp.key}`);
        expect(tpl.from_email).toContain("hello@pianolingo.online");
        expect(tpl.html_content).toContain("PianoLingo");
        expect(tpl.html_content).toContain("#6366f1");
        expect(tpl.text_content.length).toBeGreaterThan(20);
        expect(tpl.variables.length).toBeGreaterThan(0);
      }
    }
  });
});

describe("RFC 4180 CSV & Bulk Import Parser", () => {
  it("parses quoted CSV fields with embedded commas and header normalization", () => {
    const csv = `Domain,Brand Name,Product Description,Primary Color
pianolingo.online,PianoLingo,"Interactive piano, chords, and ear training",#6366f1
scholaris.co.zw,Scholaris,"School ERP & parent alerts",#0ea5e9`;

    const rows = parseCsvObjects(csv, ["domain", "brand_name", "product_description", "primary_color"]);
    expect(rows).toHaveLength(2);
    expect(rows[0]).toMatchObject({
      domain: "pianolingo.online",
      brand_name: "PianoLingo",
      product_description: "Interactive piano, chords, and ear training",
      primary_color: "#6366f1",
    });
  });

  it("parses deduplicated simple newline/comma lists", () => {
    const list = parseSimpleList("pianolingo.online\nscholaris.co.zw, pianolingo.online; baobabstack.co.zw");
    expect(list).toEqual(["pianolingo.online", "scholaris.co.zw", "baobabstack.co.zw"]);
  });
});
