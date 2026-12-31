import {
  MCP_PROTOCOL_VERSION,
  MCP_RESOURCES,
  MCP_TOOLS,
  buildMcpDiscoveryMetadata,
  handleMcpMessage,
  type McpToolExecutor,
} from "../mcp";

describe("Baobab Mail MCP Server (JSON-RPC 2.0 / Streamable HTTP)", () => {
  const mockExecutor: jest.MockedFunction<McpToolExecutor> = jest.fn();

  beforeEach(() => {
    mockExecutor.mockReset();
  });

  it("exposes discovery metadata with all 18 tools and public tools list", () => {
    const meta = buildMcpDiscoveryMetadata("https://baobabmail.dev");
    expect(meta.name).toBe("baobab-mail");
    expect(meta.version).toBe("1.2.0");
    expect(meta.endpoint).toBe("https://baobabmail.dev/api/mcp");
    expect(meta.transport).toBe("streamable-http");
    expect(meta.tools).toHaveLength(18);
    expect(meta.authentication.publicTools).toEqual(["check_email_dns", "search_domains"]);
    expect(meta.tools.map((t) => t.name)).toEqual(
      expect.arrayContaining(["get_inbox_message", "reply_to_inbox_message"])
    );
  });

  it("handles initialize with protocol version negotiation", async () => {
    const res = await handleMcpMessage(
      {
        jsonrpc: "2.0",
        id: 1,
        method: "initialize",
        params: { protocolVersion: "2024-11-05" },
      },
      mockExecutor
    );
    expect(res).not.toBeNull();
    expect(res?.error).toBeUndefined();
    const result = res?.result as { protocolVersion: string; serverInfo: { name: string } };
    expect(result.protocolVersion).toBe("2024-11-05");
    expect(result.serverInfo.name).toBe("baobab-mail");

    const fallback = await handleMcpMessage(
      {
        jsonrpc: "2.0",
        id: 2,
        method: "initialize",
        params: { protocolVersion: "1999-01-01" },
      },
      mockExecutor
    );
    expect((fallback?.result as { protocolVersion: string }).protocolVersion).toBe(
      MCP_PROTOCOL_VERSION
    );
  });

  it("returns null for JSON-RPC notifications (HTTP 202 empty body)", async () => {
    const res = await handleMcpMessage(
      { jsonrpc: "2.0", method: "notifications/initialized" },
      mockExecutor
    );
    expect(res).toBeNull();
  });

  it("responds to ping and tools/list with valid JSON Schemas", async () => {
    const ping = await handleMcpMessage({ jsonrpc: "2.0", id: "p1", method: "ping" }, mockExecutor);
    expect(ping).toEqual({ jsonrpc: "2.0", id: "p1", result: {} });

    const list = await handleMcpMessage(
      { jsonrpc: "2.0", id: 3, method: "tools/list" },
      mockExecutor
    );
    const tools = (list?.result as { tools: typeof MCP_TOOLS }).tools;
    expect(tools).toHaveLength(18);
    for (const tool of tools) {
      expect(tool.name).toMatch(/^[a-z0-9_]+$/);
      expect(tool.inputSchema.type).toBe("object");
      expect(tool.annotations.title.length).toBeGreaterThan(0);
    }
    const sendTool = tools.find((t) => t.name === "send_email");
    expect(sendTool?.inputSchema.properties.sandbox).toBeDefined();
  });

  it("lists and reads MCP resources (quickstart and OpenAPI)", async () => {
    const listed = await handleMcpMessage(
      { jsonrpc: "2.0", id: 4, method: "resources/list" },
      mockExecutor
    );
    expect((listed?.result as { resources: typeof MCP_RESOURCES }).resources).toHaveLength(2);

    const quickstart = await handleMcpMessage(
      {
        jsonrpc: "2.0",
        id: 5,
        method: "resources/read",
        params: { uri: "baobab://docs/quickstart" },
      },
      mockExecutor
    );
    const qsText = (quickstart?.result as { contents: Array<{ text: string }> }).contents[0].text;
    expect(qsText).toContain("/api/mcp");
    expect(qsText).toContain("check_email_dns");

    const missing = await handleMcpMessage(
      {
        jsonrpc: "2.0",
        id: 6,
        method: "resources/read",
        params: { uri: "baobab://does-not-exist" },
      },
      mockExecutor
    );
    expect(missing?.error?.code).toBe(-32002);
  });

  it("executes tools/call and propagates success and error states", async () => {
    mockExecutor.mockResolvedValueOnce({
      ok: true,
      status: 200,
      data: { domain: "baobabmail.dev", ready: true },
    });

    const okRes = await handleMcpMessage(
      {
        jsonrpc: "2.0",
        id: 7,
        method: "tools/call",
        params: { name: "check_email_dns", arguments: { domain: "baobabmail.dev" } },
      },
      mockExecutor
    );
    expect(mockExecutor).toHaveBeenCalledWith("check_email_dns", { domain: "baobabmail.dev" });
    const okPayload = okRes?.result as {
      isError: boolean;
      content: Array<{ text: string }>;
      structuredContent: { domain: string };
    };
    expect(okPayload.isError).toBe(false);
    expect(okPayload.structuredContent.domain).toBe("baobabmail.dev");

    mockExecutor.mockResolvedValueOnce({
      ok: false,
      status: 401,
      data: { error: "Missing or invalid authorization header" },
    });
    const unauthRes = await handleMcpMessage(
      {
        jsonrpc: "2.0",
        id: 8,
        method: "tools/call",
        params: { name: "list_domains", arguments: {} },
      },
      mockExecutor
    );
    expect((unauthRes?.result as { isError: boolean }).isError).toBe(true);
  });

  it("returns standard JSON-RPC errors for unknown tools, unknown methods, and malformed requests", async () => {
    const unknownTool = await handleMcpMessage(
      { jsonrpc: "2.0", id: 9, method: "tools/call", params: { name: "nope" } },
      mockExecutor
    );
    expect(unknownTool?.error?.code).toBe(-32602);

    const unknownMethod = await handleMcpMessage(
      { jsonrpc: "2.0", id: 10, method: "nonexistent/method" },
      mockExecutor
    );
    expect(unknownMethod?.error?.code).toBe(-32601);

    const badReq = await handleMcpMessage({ method: "ping" }, mockExecutor);
    expect(badReq?.error?.code).toBe(-32600);
  });
});
