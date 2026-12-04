"use client";

import { FormEvent, useMemo, useState } from "react";
import { Check, Copy, ExternalLink, FileText } from "lucide-react";
import { deploymentReview, launchKit } from "@/config/launch-kit";
import { site } from "@/config/site";
import { buildSesProductionRequest, type SesProductionRequestInput } from "@/lib/ses-production-request";
import { Container, Eyebrow } from "./ui/Layout";
import { AppLink, LinkButton } from "./ui/links";
import { Alert, Button, Field } from "./ui/primitives";
import { copyText } from "./ui/CopyField";
import { IconTile, PromoBand } from "./pages/PageBits";

const initialInput: SesProductionRequestInput = {
  sendingDomain: "",
  websiteUrl: "",
  region: "us-east-1",
  useCase: "",
  expectedVolume: "",
  optInSource: "",
  bounceHandling: "",
  complaintHandling: "",
};

type FieldConfig = {
  id: keyof SesProductionRequestInput;
  label: string;
  placeholder: string;
  multiline?: boolean;
  required?: boolean;
};

const fields: FieldConfig[] = [
  { id: "sendingDomain", label: "Sending domain", placeholder: "example.com", required: true },
  { id: "websiteUrl", label: "Website or app URL", placeholder: "https://example.com" },
  { id: "region", label: "AWS region", placeholder: "us-east-1", required: true },
  {
    id: "useCase",
    label: "Use case",
    placeholder: "Password resets, login codes, invoices, and account notifications",
    multiline: true,
  },
  { id: "expectedVolume", label: "Expected volume", placeholder: "2,000 messages per month with gradual ramp-up" },
  {
    id: "optInSource",
    label: "Recipient opt-in/source",
    placeholder: "Only registered users who request account email",
    multiline: true,
  },
  {
    id: "bounceHandling",
    label: "Bounce handling",
    placeholder: `SNS webhook into ${site.name} bounce handler`,
    multiline: true,
  },
  {
    id: "complaintHandling",
    label: "Complaint handling",
    placeholder: "SNS complaint webhook with suppression",
    multiline: true,
  },
];

export default function SesProductionRequestHelper() {
  const [input, setInput] = useState<SesProductionRequestInput>(initialInput);
  const [submittedInput, setSubmittedInput] = useState<SesProductionRequestInput | null>(null);
  const [copied, setCopied] = useState<"subject" | "body" | null>(null);

  const request = useMemo(() => buildSesProductionRequest(submittedInput ?? input), [input, submittedInput]);

  function updateInput(field: keyof SesProductionRequestInput, value: string) {
    setInput((current) => ({ ...current, [field]: value }));
  }

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setSubmittedInput(input);
  }

  async function copy(kind: "subject" | "body", value: string) {
    if (await copyText(value)) {
      setCopied(kind);
      window.setTimeout(() => setCopied(null), 1800);
    }
  }

  return (
    <section style={{ padding: "48px 0 72px" }}>
      <Container>
        <div
          style={{
            display: "grid",
            gridTemplateColumns: "repeat(auto-fit, minmax(320px, 1fr))",
            gap: 28,
            alignItems: "start",
          }}
        >
          <div className="rs-card rs-card-pad">
            <form onSubmit={handleSubmit} style={{ display: "flex", flexDirection: "column", gap: 14 }}>
              <IconTile icon={<FileText size={18} />} />
              <Eyebrow>Free tool · Amazon SES</Eyebrow>
              <h1 className="rs-h2">SES production request helper</h1>
              <p style={{ margin: 0, color: "var(--text-secondary)", fontSize: 14 }}>
                Draft the Amazon SES production access request from public rollout details before you send through{" "}
                {site.name} with SES. This step is specific to Amazon SES; domains sending through Brevo don&apos;t use
                the SES sandbox.
              </p>

              {fields.map((field) => (
                <Field key={field.id} label={field.label} required={field.required}>
                  {field.multiline ? (
                    <textarea
                      name={field.id}
                      className="rs-textarea"
                      value={input[field.id]}
                      onChange={(e) => updateInput(field.id, e.target.value)}
                      placeholder={field.placeholder}
                      rows={3}
                    />
                  ) : (
                    <input
                      name={field.id}
                      className="rs-input"
                      value={input[field.id]}
                      onChange={(e) => updateInput(field.id, e.target.value)}
                      placeholder={field.placeholder}
                    />
                  )}
                </Field>
              ))}

              <Button type="submit" variant="primary" size="lg">
                <FileText size={15} /> Generate request
              </Button>

              <Alert intent="warning">
                Do not paste AWS keys, SMTP passwords, customer lists, private logs or customer data into this tool.
              </Alert>
            </form>
          </div>

          <div style={{ display: "flex", flexDirection: "column", gap: 16 }}>
            <div className="rs-card rs-card-pad" style={{ display: "flex", flexDirection: "column", gap: 16 }} aria-live="polite">
              <div style={{ display: "flex", flexWrap: "wrap", justifyContent: "space-between", alignItems: "flex-start", gap: 12 }}>
                <div style={{ display: "flex", flexDirection: "column", gap: 6, flex: "1 1 220px" }}>
                  <Eyebrow>Draft output</Eyebrow>
                  <h2 className="rs-h3" style={{ overflowWrap: "anywhere" }}>
                    {request.subject}
                  </h2>
                </div>
                <Button variant="secondary" size="sm" onClick={() => copy("subject", request.subject)}>
                  {copied === "subject" ? <Check size={14} /> : <Copy size={14} />}
                  {copied === "subject" ? "Copied" : "Copy subject"}
                </Button>
              </div>
              <pre
                className="rs-code-pre"
                style={{
                  maxHeight: 540,
                  whiteSpace: "pre-wrap",
                  overflowWrap: "anywhere",
                  borderRadius: 10,
                  border: "1px solid var(--border-subtle)",
                  background: "#060608",
                }}
              >
                {request.body}
              </pre>
              <div>
                <Button variant="primary" onClick={() => copy("body", request.body)}>
                  {copied === "body" ? <Check size={14} /> : <Copy size={14} />}
                  {copied === "body" ? "Copied" : "Copy request body"}
                </Button>
              </div>
            </div>

            <PromoBand
              eyebrow="Deployment review"
              title="Want the rollout checked first?"
              actions={
                <>
                  <LinkButton
                    href={deploymentReview.checkoutUrl}
                    target="_blank"
                    variant="primary"
                    icon={<ExternalLink size={14} />}
                    iconPosition="after"
                  >
                    Book deployment review
                  </LinkButton>
                  <LinkButton
                    href={launchKit.checkoutUrl}
                    target="_blank"
                    icon={<ExternalLink size={14} />}
                    iconPosition="after"
                  >
                    Buy launch kit
                  </LinkButton>
                </>
              }
            >
              The {deploymentReview.price} deployment review covers SES sandbox status, region choice, DNS, webhook
              handling and smoke-test gaps before you send production traffic.
            </PromoBand>
            <p style={{ margin: 0, color: "var(--text-secondary)", fontSize: 13.5 }}>
              Not sure your DNS is ready? Run the free <AppLink href="/tools/email-dns-checker">email DNS checker</AppLink>{" "}
              first.
            </p>
          </div>
        </div>
      </Container>
    </section>
  );
}
