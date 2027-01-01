import assert from "node:assert/strict";
import test from "node:test";
import { characterFileKeys, copiedCheckState } from "./copy-plan";
import { pathAfterProject, pathAfterSwitch, projectPath } from "./links";
import { findWorkspace, MAIN_PROJECT, MAX_PROJECT_NAME, parseProjectName, projectEmail, type Workspace } from "./rules";

const ALL: Workspace[] = [
  { userId: "acct", id: MAIN_PROJECT, name: "Main workspace", main: true },
  { userId: "p1", id: "p1", name: "Acme", main: false },
  { userId: "p2", id: "p2", name: "p1", main: false },
];

test("a project is found by id or by name, whatever the case and spacing", () => {
  assert.equal(findWorkspace(ALL, "p1")?.userId, "p1");
  assert.equal(findWorkspace(ALL, "  aCME ")?.userId, "p1");
  for (const name of ["main", "Main Workspace", "default", "acct"]) assert.equal(findWorkspace(ALL, name)?.main, true, name);
});

test("an unknown or empty project is refused, never read as the main workspace", () => {
  for (const name of ["", "  ", "Acm", "someone-elses-id"]) assert.equal(findWorkspace(ALL, name), null, name);
});

test("project names are tidied, limited, and can't pass for the main workspace", () => {
  assert.deepEqual(parseProjectName("  Acme   2027 "), { name: "Acme 2027" });
  for (const bad of ["", "   ", null, 5, "x".repeat(MAX_PROJECT_NAME + 1), "Main", "main  workspace", "default"]) {
    assert.ok("problem" in parseProjectName(bad), String(bad));
  }
});

test("a project's address can never receive mail", () => {
  assert.match(projectEmail("abc"), /@projects\.invalid$/);
});

test("links say their project only once there is one to say", () => {
  assert.equal(projectPath(null, "/videos/j1"), "/videos/j1");
  assert.equal(projectPath("p1", "/videos/j1"), "/p/p1/videos/j1");
  assert.equal(projectPath("main", "/editor/e1"), "/p/main/editor/e1");
  for (const path of ["/billing", "/api/uploads/a.png", "https://example.com/videos/j1", "/videosx"]) assert.equal(projectPath("p1", path), path);
});

test("a project link can only lead to a page on this site", () => {
  assert.equal(pathAfterProject(["videos", "j1"], "?a=1"), "/videos/j1?a=1");
  assert.equal(pathAfterProject([]), "/dashboard");
  assert.equal(pathAfterProject(["", "evil.com"]), "/evil.com");
  assert.equal(pathAfterProject(["..", "//evil.com"]), "/%2F%2Fevil.com");
});

test("switching stays on a page every project has, and leaves one that belongs to the old project", () => {
  for (const path of ["/videos", "/create/skit", "/characters", "/dashboard"]) assert.equal(pathAfterSwitch(path), path);
  for (const path of ["/videos/j1", "/editor/e1", "/characters/c1", "/projects", "/"]) assert.equal(pathAfterSwitch(path), "/dashboard");
});

test("copying a character takes each file once, and restarts a check that was part-way", () => {
  const source = { imageKey: "a", twinConsentKey: null, media: [{ key: "a" }, { key: "b" }] };
  assert.deepEqual(characterFileKeys(source), ["a", "b"]);
  assert.equal(copiedCheckState("running"), "pending");
  assert.equal(copiedCheckState("passed"), "passed");
  assert.equal(copiedCheckState(null), null);
});
