"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import {
  AlertTriangle,
  ArrowDown,
  ArrowUp,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Columns2,
  Copy,
  GripVertical,
  Heading1,
  Image as ImageIcon,
  Minus,
  MousePointerClick,
  PanelBottom,
  PanelTop,
  Space,
  Trash2,
  Type,
  XCircle,
} from "lucide-react";
import type { Domain } from "@/lib/database";
import {
  DEFAULT_BUILDER_BLOCKS,
  DEFAULT_BUILDER_THEME,
  applyBrandProfileToTheme,
  compileBlocksToEmailHtml,
  createBlock,
  type EmailBlock,
  type EmailBlockType,
  type EmailBuilderTheme,
} from "@/lib/email-builder";
import { analyzeEmailHtml } from "@/lib/html-check";
import { Badge, Button, Field } from "./primitives";

const BLOCK_PALETTE: Array<{ type: EmailBlockType; label: string; icon: typeof Type }> = [
  { type: "header", label: "Header", icon: PanelTop },
  { type: "heading", label: "Heading", icon: Heading1 },
  { type: "paragraph", label: "Paragraph", icon: Type },
  { type: "button", label: "Button", icon: MousePointerClick },
  { type: "image", label: "Image", icon: ImageIcon },
  { type: "two_column", label: "2 Columns", icon: Columns2 },
  { type: "divider", label: "Divider", icon: Minus },
  { type: "spacer", label: "Spacer", icon: Space },
  { type: "footer", label: "Footer", icon: PanelBottom },
];

const MERGE_TAGS = ["{{first_name}}", "{{last_name}}", "{{email}}", "{{unsubscribe_url}}"];

export default function VisualEmailBuilder({
  domains = [],
  onChangeHtml,
  initialBrandName,
}: {
  domains?: Domain[];
  onChangeHtml: (html: string) => void;
  initialBrandName?: string;
}) {
  const [theme, setTheme] = useState<EmailBuilderTheme>(DEFAULT_BUILDER_THEME);
  const [blocks, setBlocks] = useState<EmailBlock[]>(() => {
    if (!initialBrandName) return DEFAULT_BUILDER_BLOCKS;
    return DEFAULT_BUILDER_BLOCKS.map((b) =>
      b.type === "header" ? { ...b, props: { ...b.props, brandName: initialBrandName } } : b
    );
  });
  const [selectedId, setSelectedId] = useState<string>(DEFAULT_BUILDER_BLOCKS[1]?.id || "");
  const [dragIndex, setDragIndex] = useState<number | null>(null);
  const [dragOverIndex, setDragOverIndex] = useState<number | null>(null);
  const nextIdRef = useRef(1);
  const [htmlCheckOpen, setHtmlCheckOpen] = useState(false);

  const compiledHtml = useMemo(() => compileBlocksToEmailHtml(blocks, theme), [blocks, theme]);
  const htmlReport = useMemo(() => analyzeEmailHtml(compiledHtml), [compiledHtml]);

  useEffect(() => {
    onChangeHtml(compiledHtml);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [compiledHtml]);

  const selectedBlock = blocks.find((b) => b.id === selectedId) || null;

  const updateBlockProps = (id: string, patch: Partial<EmailBlock["props"]>) => {
    setBlocks((prev) =>
      prev.map((b) => (b.id === id ? { ...b, props: { ...b.props, ...patch } } : b))
    );
  };

  const addBlock = (type: EmailBlockType) => {
    const next = createBlock(type);
    setBlocks((prev) => {
      const idx = prev.findIndex((b) => b.id === selectedId);
      if (idx === -1) return [...prev, next];
      const copy = [...prev];
      copy.splice(idx + 1, 0, next);
      return copy;
    });
    setSelectedId(next.id);
  };

  const moveBlock = (from: number, to: number) => {
    if (to < 0 || to >= blocks.length || from === to) return;
    setBlocks((prev) => {
      const copy = [...prev];
      const [moved] = copy.splice(from, 1);
      copy.splice(to, 0, moved);
      return copy;
    });
  };

  const duplicateBlock = (id: string) => {
    const idx = blocks.findIndex((b) => b.id === id);
    if (idx === -1) return;
    const orig = blocks[idx];
    const seq = nextIdRef.current++;
    const clone: EmailBlock = {
      ...orig,
      id: `blk-${orig.type}-copy-${seq}`,
      props: { ...orig.props },
    };
    setBlocks((prev) => {
      const copy = [...prev];
      copy.splice(idx + 1, 0, clone);
      return copy;
    });
    setSelectedId(clone.id);
  };

  const deleteBlock = (id: string) => {
    setBlocks((prev) => {
      if (prev.length <= 1) return prev;
      const next = prev.filter((b) => b.id !== id);
      if (selectedId === id) setSelectedId(next[0]?.id || "");
      return next;
    });
  };

  const handleSyncBrand = (domainId: string) => {
    const dom = domains.find((d) => d.id === domainId);
    if (!dom) return;
    const bp = (dom.brand_profile || null) as Record<string, unknown> | null;
    const synced = applyBrandProfileToTheme(bp, theme);
    setTheme(synced.theme);
    if (synced.brandName || synced.logoUrl) {
      setBlocks((prev) =>
        prev.map((b) =>
          b.type === "header"
            ? {
                ...b,
                props: {
                  ...b.props,
                  brandName: synced.brandName || b.props.brandName,
                  logoUrl: synced.logoUrl ?? b.props.logoUrl,
                },
              }
            : b
        )
      );
    }
  };

  const appendMergeTag = (tag: string) => {
    if (!selectedBlock) return;
    if (selectedBlock.type === "heading" || selectedBlock.type === "paragraph") {
      updateBlockProps(selectedBlock.id, { text: `${selectedBlock.props.text || ""}${tag}` });
    } else if (selectedBlock.type === "button" || selectedBlock.type === "footer") {
      updateBlockProps(selectedBlock.id, { url: tag });
    }
  };

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
      {/* Theme & Brand Kit Sync Bar */}
      <div
        style={{
          display: "flex",
          flexWrap: "wrap",
          gap: 10,
          alignItems: "center",
          justifyContent: "space-between",
          padding: "9px 11px",
          border: "1px solid var(--border-subtle)",
          borderRadius: 10,
          background: "var(--bg-subtle)",
        }}
      >
        <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
          <span style={{ fontSize: 11.5, fontWeight: 600, color: "var(--text-secondary)" }}>Theme:</span>
          <label style={{ display: "inline-flex", alignItems: "center", gap: 4, fontSize: 11.5, color: "var(--text-muted)" }}>
            Accent
            <input
              type="color"
              aria-label="Accent color"
              value={theme.accentColor}
              onChange={(e) => setTheme((t) => ({ ...t, accentColor: e.target.value }))}
              style={{ width: 22, height: 22, border: "1px solid var(--border-default)", borderRadius: 4, padding: 0, cursor: "pointer" }}
            />
          </label>
          <label style={{ display: "inline-flex", alignItems: "center", gap: 4, fontSize: 11.5, color: "var(--text-muted)" }}>
            BG
            <input
              type="color"
              aria-label="Background color"
              value={theme.backgroundColor}
              onChange={(e) => setTheme((t) => ({ ...t, backgroundColor: e.target.value }))}
              style={{ width: 22, height: 22, border: "1px solid var(--border-default)", borderRadius: 4, padding: 0, cursor: "pointer" }}
            />
          </label>
          <label style={{ display: "inline-flex", alignItems: "center", gap: 4, fontSize: 11.5, color: "var(--text-muted)" }}>
            Card
            <input
              type="color"
              aria-label="Card color"
              value={theme.surfaceColor}
              onChange={(e) => setTheme((t) => ({ ...t, surfaceColor: e.target.value }))}
              style={{ width: 22, height: 22, border: "1px solid var(--border-default)", borderRadius: 4, padding: 0, cursor: "pointer" }}
            />
          </label>
        </div>

        {domains.length > 0 ? (
          <select
            className="rs-select"
            style={{ width: "auto", minWidth: 165, height: 30, fontSize: 12 }}
            defaultValue=""
            onChange={(e) => {
              if (e.target.value) handleSyncBrand(e.target.value);
              e.target.value = "";
            }}
          >
            <option value="">Sync Brand Kit…</option>
            {domains.map((d) => (
              <option key={d.id} value={d.id}>
                {d.domain}
              </option>
            ))}
          </select>
        ) : null}
      </div>

      {/* Live HTML Compatibility & Gmail 102 KB Clip Checker */}
      <div
        style={{
          border: "1px solid var(--border-subtle)",
          borderRadius: 10,
          background: "var(--bg-surface)",
          overflow: "hidden",
        }}
      >
        <button
          type="button"
          onClick={() => setHtmlCheckOpen((o) => !o)}
          style={{
            width: "100%",
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
            gap: 8,
            padding: "8px 11px",
            background: "transparent",
            border: "none",
            cursor: "pointer",
            fontSize: 12,
            color: "var(--text-primary)",
          }}
        >
          <span style={{ display: "inline-flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
            <Badge
              tone={
                htmlReport.overallStatus === "fail"
                  ? "danger"
                  : htmlReport.overallStatus === "warn"
                    ? "warning"
                    : "success"
              }
            >
              HTML Check {htmlReport.score}/100
            </Badge>
            <span className="rs-mono" style={{ fontSize: 11.5, color: "var(--text-muted)" }}>
              {htmlReport.kbSize} KB / 100 KB Gmail limit
            </span>
          </span>
          <span style={{ display: "inline-flex", alignItems: "center", gap: 6, color: "var(--text-muted)", fontSize: 11.5 }}>
            {htmlReport.counts.fail > 0
              ? `${htmlReport.counts.fail} fail`
              : htmlReport.counts.warn > 0
                ? `${htmlReport.counts.warn} warn`
                : "All checks pass"}
            {htmlCheckOpen ? <ChevronUp size={13} /> : <ChevronDown size={13} />}
          </span>
        </button>

        {htmlCheckOpen ? (
          <div
            style={{
              borderTop: "1px solid var(--border-subtle)",
              padding: "9px 11px",
              display: "flex",
              flexDirection: "column",
              gap: 6,
              background: "var(--bg-subtle)",
              maxHeight: 200,
              overflowY: "auto",
            }}
          >
            {htmlReport.checks.map((c) => (
              <div
                key={c.id}
                style={{
                  display: "flex",
                  alignItems: "flex-start",
                  gap: 7,
                  fontSize: 12,
                  color: "var(--text-secondary)",
                }}
              >
                {c.severity === "pass" ? (
                  <CheckCircle2 size={13} style={{ color: "var(--accent-emerald)", flexShrink: 0, marginTop: 2 }} />
                ) : c.severity === "warn" ? (
                  <AlertTriangle size={13} style={{ color: "var(--accent-amber)", flexShrink: 0, marginTop: 2 }} />
                ) : (
                  <XCircle size={13} style={{ color: "var(--accent-rose)", flexShrink: 0, marginTop: 2 }} />
                )}
                <div style={{ minWidth: 0 }}>
                  <strong style={{ color: "var(--text-primary)" }}>{c.title}:</strong> {c.summary}
                </div>
              </div>
            ))}
          </div>
        ) : null}
      </div>

      {/* Block Palette */}
      <div style={{ display: "flex", flexWrap: "wrap", gap: 6 }}>
        {BLOCK_PALETTE.map(({ type, label, icon: Icon }) => (
          <button
            key={type}
            type="button"
            onClick={() => addBlock(type)}
            style={{
              display: "inline-flex",
              alignItems: "center",
              gap: 5,
              padding: "5px 9px",
              borderRadius: 7,
              border: "1px solid var(--border-default)",
              background: "var(--bg-surface)",
              color: "var(--text-secondary)",
              fontSize: 11.5,
              fontWeight: 500,
              cursor: "pointer",
            }}
          >
            <Icon size={12} /> + {label}
          </button>
        ))}
      </div>

      {/* Draggable Block Stack */}
      <div style={{ display: "flex", flexDirection: "column", gap: 6, maxHeight: 230, overflowY: "auto", paddingRight: 2 }}>
        {blocks.map((block, idx) => {
          const isSelected = block.id === selectedId;
          const isDropTarget = dragOverIndex === idx && dragIndex !== idx;
          const previewText =
            block.props.text ||
            block.props.label ||
            block.props.brandName ||
            block.props.leftTitle ||
            block.props.alt ||
            block.props.address ||
            block.type;

          return (
            <div
              key={block.id}
              draggable
              onDragStart={() => setDragIndex(idx)}
              onDragOver={(e) => {
                e.preventDefault();
                setDragOverIndex(idx);
              }}
              onDragLeave={() => setDragOverIndex(null)}
              onDrop={(e) => {
                e.preventDefault();
                if (dragIndex !== null) moveBlock(dragIndex, idx);
                setDragIndex(null);
                setDragOverIndex(null);
              }}
              onDragEnd={() => {
                setDragIndex(null);
                setDragOverIndex(null);
              }}
              onClick={() => setSelectedId(block.id)}
              style={{
                display: "flex",
                alignItems: "center",
                gap: 8,
                padding: "7px 10px",
                borderRadius: 8,
                border: isDropTarget
                  ? "1.5px dashed var(--text-primary)"
                  : isSelected
                    ? "1px solid var(--text-primary)"
                    : "1px solid var(--border-subtle)",
                background: isSelected ? "var(--bg-active)" : "var(--bg-surface)",
                cursor: "pointer",
              }}
            >
              <GripVertical size={13} style={{ color: "var(--text-muted)", flexShrink: 0, cursor: "grab" }} />
              <div style={{ minWidth: 0, flex: 1 }}>
                <div style={{ fontSize: 11, fontWeight: 600, textTransform: "uppercase", letterSpacing: "0.04em", color: "var(--text-muted)" }}>
                  {block.type.replace("_", " ")}
                </div>
                <div
                  style={{
                    fontSize: 12.5,
                    color: "var(--text-primary)",
                    overflow: "hidden",
                    textOverflow: "ellipsis",
                    whiteSpace: "nowrap",
                  }}
                >
                  {previewText}
                </div>
              </div>
              <div style={{ display: "flex", gap: 2, flexShrink: 0 }} onClick={(e) => e.stopPropagation()}>
                <Button type="button" variant="ghost" size="sm" iconOnly disabled={idx === 0} onClick={() => moveBlock(idx, idx - 1)} aria-label="Move block up">
                  <ArrowUp size={12} />
                </Button>
                <Button type="button" variant="ghost" size="sm" iconOnly disabled={idx === blocks.length - 1} onClick={() => moveBlock(idx, idx + 1)} aria-label="Move block down">
                  <ArrowDown size={12} />
                </Button>
                <Button type="button" variant="ghost" size="sm" iconOnly onClick={() => duplicateBlock(block.id)} aria-label="Duplicate block">
                  <Copy size={12} />
                </Button>
                <Button type="button" variant="ghost" size="sm" iconOnly disabled={blocks.length <= 1} onClick={() => deleteBlock(block.id)} aria-label="Delete block">
                  <Trash2 size={12} style={{ color: "var(--accent-rose)" }} />
                </Button>
              </div>
            </div>
          );
        })}
      </div>

      {/* Selected Block Inspector */}
      {selectedBlock ? (
        <div
          style={{
            padding: 12,
            borderRadius: 10,
            border: "1px solid var(--border-default)",
            background: "var(--bg-subtle)",
            display: "flex",
            flexDirection: "column",
            gap: 9,
          }}
        >
          <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", flexWrap: "wrap", gap: 6 }}>
            <span style={{ fontSize: 11.5, fontWeight: 600, textTransform: "uppercase", letterSpacing: "0.04em", color: "var(--text-secondary)" }}>
              Edit {selectedBlock.type.replace("_", " ")}
            </span>
            <div style={{ display: "flex", gap: 4, flexWrap: "wrap" }}>
              {MERGE_TAGS.map((tag) => (
                <button
                  key={tag}
                  type="button"
                  onClick={() => appendMergeTag(tag)}
                  className="rs-mono"
                  style={{
                    fontSize: 10.5,
                    padding: "2px 6px",
                    borderRadius: 5,
                    border: "1px solid var(--border-default)",
                    background: "var(--bg-surface)",
                    color: "var(--text-secondary)",
                    cursor: "pointer",
                  }}
                >
                  {tag}
                </button>
              ))}
            </div>
          </div>

          {selectedBlock.type === "header" ? (
            <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 8 }}>
              <Field label="Brand name">
                <input
                  className="rs-input"
                  value={selectedBlock.props.brandName || ""}
                  onChange={(e) => updateBlockProps(selectedBlock.id, { brandName: e.target.value })}
                />
              </Field>
              <Field label="Logo URL (optional)">
                <input
                  className="rs-input rs-mono"
                  placeholder="https://..."
                  value={selectedBlock.props.logoUrl || ""}
                  onChange={(e) => updateBlockProps(selectedBlock.id, { logoUrl: e.target.value })}
                />
              </Field>
            </div>
          ) : null}

          {selectedBlock.type === "heading" ? (
            <Field label="Heading text">
              <input
                className="rs-input"
                value={selectedBlock.props.text || ""}
                onChange={(e) => updateBlockProps(selectedBlock.id, { text: e.target.value })}
              />
            </Field>
          ) : null}

          {selectedBlock.type === "paragraph" ? (
            <Field label="Paragraph text">
              <textarea
                className="rs-textarea"
                rows={3}
                value={selectedBlock.props.text || ""}
                onChange={(e) => updateBlockProps(selectedBlock.id, { text: e.target.value })}
              />
            </Field>
          ) : null}

          {selectedBlock.type === "button" ? (
            <div style={{ display: "grid", gridTemplateColumns: "1fr 1.4fr", gap: 8 }}>
              <Field label="Button label">
                <input
                  className="rs-input"
                  value={selectedBlock.props.label || ""}
                  onChange={(e) => updateBlockProps(selectedBlock.id, { label: e.target.value })}
                />
              </Field>
              <Field label="Target URL">
                <input
                  className="rs-input rs-mono"
                  placeholder="https://..."
                  value={selectedBlock.props.url || ""}
                  onChange={(e) => updateBlockProps(selectedBlock.id, { url: e.target.value })}
                />
              </Field>
            </div>
          ) : null}

          {selectedBlock.type === "image" ? (
            <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 8 }}>
              <Field label="Image URL">
                <input
                  className="rs-input rs-mono"
                  placeholder="https://..."
                  value={selectedBlock.props.src || ""}
                  onChange={(e) => updateBlockProps(selectedBlock.id, { src: e.target.value })}
                />
              </Field>
              <Field label="Alt text">
                <input
                  className="rs-input"
                  value={selectedBlock.props.alt || ""}
                  onChange={(e) => updateBlockProps(selectedBlock.id, { alt: e.target.value })}
                />
              </Field>
            </div>
          ) : null}

          {selectedBlock.type === "spacer" ? (
            <Field label="Height (px)">
              <input
                type="number"
                min={8}
                max={80}
                className="rs-input"
                value={selectedBlock.props.height ?? 24}
                onChange={(e) => updateBlockProps(selectedBlock.id, { height: Number(e.target.value) || 24 })}
              />
            </Field>
          ) : null}

          {selectedBlock.type === "two_column" ? (
            <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 8 }}>
              <Field label="Left title">
                <input
                  className="rs-input"
                  value={selectedBlock.props.leftTitle || ""}
                  onChange={(e) => updateBlockProps(selectedBlock.id, { leftTitle: e.target.value })}
                />
              </Field>
              <Field label="Right title">
                <input
                  className="rs-input"
                  value={selectedBlock.props.rightTitle || ""}
                  onChange={(e) => updateBlockProps(selectedBlock.id, { rightTitle: e.target.value })}
                />
              </Field>
              <Field label="Left body">
                <textarea
                  className="rs-textarea"
                  rows={2}
                  value={selectedBlock.props.leftBody || ""}
                  onChange={(e) => updateBlockProps(selectedBlock.id, { leftBody: e.target.value })}
                />
              </Field>
              <Field label="Right body">
                <textarea
                  className="rs-textarea"
                  rows={2}
                  value={selectedBlock.props.rightBody || ""}
                  onChange={(e) => updateBlockProps(selectedBlock.id, { rightBody: e.target.value })}
                />
              </Field>
            </div>
          ) : null}

          {selectedBlock.type === "footer" ? (
            <div style={{ display: "grid", gridTemplateColumns: "1.4fr 1fr", gap: 8 }}>
              <Field label="Footer text">
                <input
                  className="rs-input"
                  value={selectedBlock.props.address || ""}
                  onChange={(e) => updateBlockProps(selectedBlock.id, { address: e.target.value })}
                />
              </Field>
              <Field label="Unsubscribe label">
                <input
                  className="rs-input"
                  value={selectedBlock.props.unsubscribeLabel || ""}
                  onChange={(e) => updateBlockProps(selectedBlock.id, { unsubscribeLabel: e.target.value })}
                />
              </Field>
            </div>
          ) : null}

          {["header", "heading", "paragraph", "button", "image", "footer"].includes(selectedBlock.type) ? (
            <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
              <span style={{ fontSize: 11.5, color: "var(--text-muted)" }}>Align:</span>
              {(["left", "center", "right"] as const).map((a) => (
                <button
                  key={a}
                  type="button"
                  onClick={() => updateBlockProps(selectedBlock.id, { align: a })}
                  style={{
                    fontSize: 11,
                    padding: "2px 8px",
                    borderRadius: 6,
                    border: "1px solid var(--border-default)",
                    background: (selectedBlock.props.align || "left") === a ? "var(--text-primary)" : "var(--bg-surface)",
                    color: (selectedBlock.props.align || "left") === a ? "var(--bg-surface)" : "var(--text-secondary)",
                    cursor: "pointer",
                  }}
                >
                  {a}
                </button>
              ))}
            </div>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}
