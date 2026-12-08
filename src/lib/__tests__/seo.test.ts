import {
  buildBreadcrumbJsonLd,
  buildDnsCheckerAppJsonLd,
  buildFaqJsonLd,
  buildOrganizationJsonLd,
  buildSoftwareApplicationJsonLd,
  buildWebSiteJsonLd,
} from "../seo";
import { site } from "@/config/site";

describe("SEO & Schema.org JSON-LD builders", () => {
  it("builds valid Organization and WebSite JSON-LD", () => {
    const org = buildOrganizationJsonLd();
    expect(org["@context"]).toBe("https://schema.org");
    expect(org["@type"]).toBe("Organization");
    expect(org.name).toBe(site.company);

    const web = buildWebSiteJsonLd();
    expect(web["@type"]).toBe("WebSite");
    expect(web.url).toBe(site.url);
    expect(web.inLanguage).toBe("en");
  });

  it("builds SoftwareApplication schema with Free, Pro, and Scale offers", () => {
    const app = buildSoftwareApplicationJsonLd();
    expect(app["@type"]).toBe("SoftwareApplication");
    expect(app.applicationCategory).toBe("DeveloperApplication");
    expect(app.offers).toHaveLength(3);
    expect(app.offers[0].price).toBe("0");
    expect(app.featureList.length).toBeGreaterThanOrEqual(6);
  });

  it("builds ordered BreadcrumbList and FAQPage schemas", () => {
    const crumbs = buildBreadcrumbJsonLd([
      { name: "Home", path: "/" },
      { name: "Pricing", path: "/pricing" },
    ]);
    expect(crumbs["@type"]).toBe("BreadcrumbList");
    expect(crumbs.itemListElement[0].position).toBe(1);
    expect(crumbs.itemListElement[1].position).toBe(2);
    expect(crumbs.itemListElement[1].item).toBe(`${site.url}/pricing`);

    const faq = buildFaqJsonLd([{ q: "Is there a free tier?", a: "Yes, 5,000 emails/month." }]);
    expect(faq["@type"]).toBe("FAQPage");
    expect(faq.mainEntity[0]["@type"]).toBe("Question");
    expect(faq.mainEntity[0].acceptedAnswer.text).toContain("5,000");
  });

  it("builds free WebApplication schema for the DNS Checker tool", () => {
    const tool = buildDnsCheckerAppJsonLd();
    expect(tool["@type"]).toBe("WebApplication");
    expect(tool.url).toBe(`${site.url}/tools/email-dns-checker`);
    expect(tool.offers.price).toBe("0");
  });
});
