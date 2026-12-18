import { expect, test } from "bun:test"
import { mkdtemp, rm } from "node:fs/promises"
import { tmpdir } from "node:os"
import { join } from "node:path"

test("cache footer renders the latest step cache share and warm window", async () => {
  const child = Bun.spawn([process.execPath, "-e", `
    import plugin from "./dist/tui.js";
    import { testRender } from "@opentui/solid";
    let slot;
    const cleanup = plugin.setup({
      theme: { text: { muted: "#555555", base: "#ffffff", feedback: { error: { base: "#ff0000" }, warning: { base: "#ffff00" }, success: { base: "#00ff00" } } } },
      options: {},
      data: { session: { get: () => ({}), message: { list: () => [{ id: "a", type: "assistant", tokens: { input: 10, cache: { read: 90, write: 0 } }, time: { created: Date.now(), completed: Date.now() } }] } } },
      ui: { slot: value => { slot = value; return () => {}; } },
    });
    const test = await testRender(() => slot.render({ mode: "normal", sessionID: "session" }), { width: 60, height: 4 });
    const flush = () => new Promise(resolve => setImmediate(resolve));
    try {
      await flush(); await test.renderOnce();
      if (!test.captureCharFrame().includes("Cache: 90% 5m")) throw new Error("Missing cache indicator: " + test.captureCharFrame());
    } finally { cleanup(); test.renderer.destroy(); }
  `], { cwd: import.meta.dir, stdout: "pipe", stderr: "pipe" })
  const error = await new Response(child.stderr).text()
  expect(await child.exited, error).toBe(0)
})

test("Git and npm consumers install the committed artifact without dependency preparation", async () => {
  const manifest = await Bun.file(join(import.meta.dir, "package.json")).json()
  for (const name of ["build", "prepare", "prepack", "preinstall", "install", "postinstall"]) {
    expect(manifest.scripts[name]).toBeUndefined()
  }
  expect(manifest.exports["./tui"]).toBe("./dist/tui.js")
})

test("published TUI entry imports without falling back to React", async () => {
  const directory = await mkdtemp(join(tmpdir(), "cacheindicator-package-"))
  try {
    const pack = Bun.spawn(["npm", "pack", "--pack-destination", directory, "--json"], {
      cwd: import.meta.dir,
      stdout: "pipe",
      stderr: "pipe",
    })
    const output = await new Response(pack.stdout).text()
    const errors = await new Response(pack.stderr).text()
    expect(await pack.exited, errors).toBe(0)
    const parsed = JSON.parse(output)
    const manifest = Array.isArray(parsed) ? parsed[0] : parsed
    expect(manifest.files.some((file: { path: string }) => file.path === "dist/tui.js")).toBe(true)
    const extract = Bun.spawn(["tar", "-xzf", join(directory, manifest.filename), "-C", directory])
    expect(await extract.exited).toBe(0)
    // Resolve dependencies from the development checkout, but load the shipped
    // files outside it so a checkout-only tsconfig cannot mask packaging bugs.
    const { symlink } = await import("node:fs/promises")
    await symlink(join(import.meta.dir, "node_modules"), join(directory, "package", "node_modules"))
    const entrypoint = join(directory, "package", "dist", "tui.js")
    const child = Bun.spawn([process.execPath, "-e", `await import(${JSON.stringify(entrypoint)}); console.log("TUI imported")`], {
      cwd: directory,
      stdout: "pipe",
      stderr: "pipe",
    })
    const stdout = await new Response(child.stdout).text()
    const stderr = await new Response(child.stderr).text()
    expect(await child.exited, stderr).toBe(0)
    expect(stdout).toContain("TUI imported")
  } finally {
    await rm(directory, { recursive: true, force: true })
  }
})
