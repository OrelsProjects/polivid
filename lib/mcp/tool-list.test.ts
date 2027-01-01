import assert from "node:assert/strict";
import test from "node:test";
import { MCP_AUTO_APPROVE_UNDER_CREDITS } from "@/lib/billing/auto-approve";
import { renderDescription } from "@/lib/tools/describe";
import { MCP_TOOL_DEFS } from "@/lib/tools/registry";
import { CONFIRM_FIELD, CONFIRM_SPEND_TOOL, DECLINE_SPEND_TOOL, PROJECT_FIELD } from "./canonical";
import { isAccountTool, listMcpTools, MCP_TOOLS, mcpApprovalLine, mcpInstructions, mcpNeedsQuote, needsConfirmation } from "./tool-list";

const tool = (name: string) => {
  const definition = MCP_TOOLS.get(name);
  assert.ok(definition, name);
  return definition;
};

test("every MCP tool lists an object schema", () => {
  const tools = listMcpTools();
  // Every registry tool, plus confirm_spend and decline_spend.
  assert.equal(tools.length, MCP_TOOL_DEFS.length + 2);
  for (const tool of tools) {
    assert.equal(tool.inputSchema.type, "object", tool.name);
    assert.ok(tool.description && tool.description.length > 0, tool.name);
    assert.equal("$schema" in tool.inputSchema, false, tool.name);
  }
});

test("approval tools, and only those, advertise the confirm token", () => {
  for (const definition of MCP_TOOL_DEFS) {
    const listed = listMcpTools().find((tool) => tool.name === definition.name);
    assert.ok(listed);
    const has = Boolean(listed.inputSchema.properties && CONFIRM_FIELD in listed.inputSchema.properties);
    assert.equal(has, needsConfirmation(definition), definition.name);
    if (definition.effects.spendsCredits || definition.effects.destructive) assert.equal(has, true, definition.name);
  }
});

test("no tool already uses the confirm field name", () => {
  for (const definition of MCP_TOOL_DEFS) {
    const shape = (definition.inputSchema as { shape?: Record<string, unknown> }).shape ?? {};
    assert.equal(CONFIRM_FIELD in shape, false, definition.name);
  }
});

test("every tool can be pointed at a project, except the ones that manage projects", () => {
  for (const definition of MCP_TOOL_DEFS) {
    const listed = listMcpTools().find((tool) => tool.name === definition.name);
    const shape = (definition.inputSchema as { shape?: Record<string, unknown> }).shape ?? {};
    if (isAccountTool(definition)) continue;
    // A tool's own field of that name would be taken off before the tool saw it.
    assert.equal(PROJECT_FIELD in shape, false, definition.name);
    assert.ok(listed?.inputSchema.properties && PROJECT_FIELD in listed.inputSchema.properties, definition.name);
    assert.equal(listed.inputSchema.required?.includes(PROJECT_FIELD) ?? false, false, definition.name);
  }
});

test("everything that deletes for good asks first", () => {
  for (const name of ["delete_project", "delete_video", "delete_character", "delete_preset", "delete_upload", "delete_edit"]) {
    assert.equal(mcpNeedsQuote(tool(name), 0), true, name);
  }
});

test("instructions name every MCP tool", () => {
  const text = mcpInstructions();
  for (const definition of MCP_TOOL_DEFS) assert.ok(text.includes(`- ${definition.name}:`), definition.name);
});

test("confirm_spend is listed once, takes only the token, and shows the video card", () => {
  const confirm = listMcpTools().filter((tool) => tool.name === CONFIRM_SPEND_TOOL);
  assert.equal(confirm.length, 1);
  assert.deepEqual(confirm[0].inputSchema.required, [CONFIRM_FIELD]);
  assert.deepEqual(Object.keys(confirm[0].inputSchema.properties ?? {}), [CONFIRM_FIELD, "via"]);
  assert.ok((confirm[0]._meta as { ui?: { resourceUri?: string } }).ui?.resourceUri);
  assert.ok(mcpInstructions().includes(CONFIRM_SPEND_TOOL));
});

test("decline_spend is listed once and needs only the token", () => {
  const decline = listMcpTools().filter((tool) => tool.name === DECLINE_SPEND_TOOL);
  assert.equal(decline.length, 1);
  assert.deepEqual(decline[0].inputSchema.required, [CONFIRM_FIELD]);
  assert.ok(mcpInstructions().includes(DECLINE_SPEND_TOOL));
});

test("over MCP a spend under 50 credits runs, and 50 or an unknown price waits", () => {
  assert.equal(MCP_AUTO_APPROVE_UNDER_CREDITS, 50);
  const video = tool("make_prompt_video");
  assert.equal(mcpApprovalLine(video), 50);
  assert.equal(mcpNeedsQuote(video, 0), false);
  assert.equal(mcpNeedsQuote(video, 49), false);
  assert.equal(mcpNeedsQuote(video, 50), true);
  assert.equal(mcpNeedsQuote(video, 199), true);
  assert.equal(mcpNeedsQuote(video, null), true);
  // Every credit tool that has no line of its own follows the same one.
  for (const definition of MCP_TOOL_DEFS) {
    if (!definition.effects.spendsCredits || definition.effects.destructive || definition.approvalCredits !== undefined) continue;
    assert.equal(mcpNeedsQuote(definition, 49), false, definition.name);
    assert.equal(mcpNeedsQuote(definition, 50), true, definition.name);
  }
});

test("a low price never waives the ask for something that can't be undone", () => {
  for (const definition of MCP_TOOL_DEFS) {
    if (!definition.effects.destructive) continue;
    assert.equal(mcpNeedsQuote(definition, 0), true, definition.name);
  }
  assert.equal(mcpNeedsQuote(tool("get_video"), 0), false);
});

test("a tool with a lower line of its own keeps it over MCP", () => {
  const storyboard = tool("make_storyboard");
  assert.equal(mcpApprovalLine(storyboard), 30);
  assert.equal(mcpNeedsQuote(storyboard, 29), false);
  assert.equal(mcpNeedsQuote(storyboard, 30), true);
  const refilm = tool("production_refilm_shot");
  assert.equal(mcpApprovalLine(refilm), 1);
  assert.equal(mcpNeedsQuote(refilm, 1), true);
});

test("the listing tells agents the MCP line, not the Coach's", () => {
  const listed = (name: string) => listMcpTools().find((item) => item.name === name)?.description ?? "";
  const video = listed("make_prompt_video");
  assert.ok(video.includes("Needs approval at 50 credits or more"), video);
  assert.ok(video.includes("under 50 credits runs right away"), video);
  assert.ok(!video.includes("200"), video);
  assert.ok(listed("cancel_video").includes("runs in two steps"));
  assert.ok(listed("production_refilm_shot").includes("runs in two steps"));
  const instructions = mcpInstructions();
  assert.ok(instructions.includes("under 50 credits runs right away"));
  assert.ok(!instructions.includes("at 200 credits"));
  // The Coach still asks at 200.
  assert.ok(renderDescription(tool("make_prompt_video")).includes("Needs approval at 200 credits or more"));
});
