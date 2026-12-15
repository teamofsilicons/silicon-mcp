import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { chromium } from "playwright-core";

const url = process.env.BASE_URL || "http://127.0.0.1:4177/";
const sample = JSON.parse(await readFile("../examples/docs.json", "utf8"));
const browser = await chromium.launch({ channel: "chrome", headless: true });

async function testPage(width) {
  const page = await browser.newPage({
    viewport: { width, height: 850 },
    reducedMotion: "reduce",
  });
  page.setDefaultTimeout(8000);
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  page.on("response", (r) => {
    if (r.status() >= 400) errors.push(r.status() + " " + r.url());
  });
  page.on("request", (r) => {
    if (["fetch", "xhr"].includes(r.resourceType()))
      errors.push("Unexpected request " + r.url());
  });

  const byName = (role, name) => page.getByRole(role, { name, exact: true });
  const button = (name) => byName("button", name);
  const link = (name) => byName("link", name);
  const config = async () =>
    JSON.parse(await page.getByLabel("Generated configuration").textContent());

  async function checkLayout() {
    await page.locator("main h1").waitFor();
    assert.ok(
      await page.evaluate(async () => {
        await document.fonts.ready;
        const art = document.querySelector("main section img");
        await art.decode();
        return (
          art.naturalWidth > 300 &&
          document.fonts.check("500 16px Allo") &&
          document.documentElement.scrollWidth <= innerWidth &&
          art.getBoundingClientRect().width >=
            Math.min(250, innerWidth * 0.7) &&
          art.getBoundingClientRect().left >= -1 &&
          art.getBoundingClientRect().right <= innerWidth + 1 &&
          art.src.endsWith(
            location.hash.startsWith("#power-users")
              ? "/panel.webp"
              : "/terminal.webp",
          )
        );
      }),
      "Layout or artwork at " + width,
    );
  }
  try {
    await page.goto(url);
    await checkLayout();
    await byName("heading", "Turn MCP servers into commands.").waitFor();
    const display = button("Show example output for docs --help");
    await display.focus();
    await page.keyboard.press("Enter");
    const tools = await page.locator("main figure figcaption").textContent();
    assert.match(tools, /fetch_openai_doc/);
    assert.match(tools, /search_openai_docs/);
    await button("Show the docs command").click();
    await display.waitFor();
    await button("Download").click();
    const downloads = await page
      .locator("#downloads a[download]")
      .evaluateAll((links) => links.map((item) => item.href));
    assert.deepEqual(
      downloads.map((href) => new URL(href).pathname.split("/").pop()).sort(),
      [
        "SHA256SUMS",
        "silicon-mcp-linux-arm64.zip",
        "silicon-mcp-linux.zip",
        "silicon-mcp-macos.zip",
        "silicon-mcp-windows.zip",
      ],
    );
    assert.ok(
      downloads.every((href) =>
        href.startsWith(
          "https://github.com/teamofsilicons/silicon-mcp/releases/download/",
        ),
      ),
    );
    await page.keyboard.press("Escape");
    assert.equal(await page.locator("#downloads").isVisible(), false);
    await link("How it works").click();
    await page.waitForURL(url + "#home/how");
    assert.match(
      await page.locator("#how pre").textContent(),
      /search_openai_docs/,
    );
    await button("Git").click();
    assert.match(
      await page.locator("#how pre").textContent(),
      /git_create_branch/,
    );
    await page.getByText("14 tools", { exact: true }).waitFor();
    await page.getByText("On branch main", { exact: true }).waitFor();
    assert.equal(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth,
      ),
      true,
    );
    await button("OpenAI Docs").click();
    await page.getByText("5 tools", { exact: true }).waitFor();
    await link("Get started").click();
    await page.waitForURL(url + "#home/start");
    await button("Windows").click();
    await page
      .getByText(".\\silicon-mcp.exe mount docs.json --tools-only")
      .waitFor();
    await link("Download for Windows").waitFor();
    await button("Linux").click();
    await link("Linux ARM64").waitFor();
    await link("Linux x64").waitFor();
    await button("macOS").click();
    await page
      .getByText("./silicon-mcp mount docs.json --tools-only")
      .waitFor();
    await link("Download for macOS").waitFor();

    if (width <= 850) await button("Navigation").click();
    await page
      .locator("header")
      .getByRole("link", { name: "Power users" })
      .click();
    await page.waitForURL(url + "#power-users");
    await link("Build a configuration").click();
    await page.waitForURL(url + "#power-users/builder");
    await checkLayout();
    assert.deepEqual(await config(), sample);
    const [file] = await Promise.all([
      page.waitForEvent("download"),
      link("Download servers.json").click(),
    ]);
    assert.equal(file.suggestedFilename(), "servers.json");
    assert.deepEqual(
      JSON.parse(await readFile(await file.path(), "utf8")),
      sample,
    );
    await button("Copy configuration").click();
    await page.getByText("Copied", { exact: true }).waitFor();
    await button("Temporary").click();
    await page.getByLabel("Skip resource and skill snapshots").check();
    await page.getByLabel("Reserved commands").fill("docs, git");
    await page
      .getByText(
        "./silicon-mcp mount servers.json --tools-only --reserve docs --reserve git",
        { exact: true },
      )
      .waitFor();
    await page.getByLabel("Reserved commands").fill("bad & name");
    assert.equal(await link("Download servers.json").count(), 0);
    await page.getByLabel("Reserved commands").fill("");
    for (const invalid of [
      "http://example.com",
      "https://me:pass@example.com",
      "https://example.com/?query=1",
      "https://example.com/#fragment",
    ]) {
      await page.getByLabel("Endpoint URL").fill(invalid);
      assert.equal(await link("Download servers.json").count(), 0);
    }
    await page.getByLabel("Endpoint URL").fill("https://example.com/mcp");
    await page.getByLabel("Authentication").selectOption("env");
    await page.getByLabel("Variable name").fill("WORK_TOKEN");
    assert.equal((await config()).mcpServers.docs.bearerTokenEnv, "WORK_TOKEN");
    await page.getByLabel("Authentication").selectOption("oauth");
    await button("Add server").click();
    await page.getByLabel("Server name").fill("docs");
    await page
      .getByRole("status")
      .filter({ hasText: "Give each server a unique name." })
      .waitFor();
    await page.getByLabel("Server name").fill("local");
    await page.getByLabel("Executable").fill("node");
    await page.getByLabel("Arguments").fill("index.js\n--port\n8080");
    assert.deepEqual((await config()).mcpServers, {
      docs: { url: "https://example.com/mcp" },
      local: { command: "node", args: ["index.js", "--port", "8080"] },
    });
    assert.match(
      await page.locator("#builder").textContent(),
      /install servers.json --no-mount --tools-only\nsilicon-mcp auth login docs\nsilicon-mcp mount docs\nsilicon-mcp mount local/,
    );
    await page.goto(url + "#home/start");
    await button("Windows").click();
    await page.goto(url + "#power-users/builder");
    assert.equal((await config()).mcpServers.local.command, "node");
    await button("Remove selected server").click();
    assert.deepEqual(Object.keys((await config()).mcpServers), ["docs"]);
    await link("Read the guide").click();
    await page
      .getByText("Use Git and OpenAI Docs in one shell", { exact: true })
      .click();
    const example = page.locator("#guide details[open] pre");
    const serverPair = JSON.parse(await example.first().textContent());
    assert.deepEqual(serverPair.mcpServers.docs, sample.mcpServers.docs);
    assert.deepEqual(serverPair.mcpServers.git, {
      command: "mcp-server-git",
      args: ["--repository", "."],
    });
    assert.match(
      await example.last().textContent(),
      /git1 git_status --repo_path \./,
    );
    assert.equal(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth,
      ),
      true,
    );
    await page.getByText("Sign in with OAuth", { exact: true }).click();
    await page.getByText(/The browser opens for consent/).waitFor();
    await link("Back to top").click();
    await page.waitForFunction(() => window.scrollY < 2);
    assert.deepEqual(errors, []);
    console.log(
      "Passed at " +
        width +
        "px — layout, navigation, CLI steps, configuration, validation and guide",
    );
  } finally {
    await page.close();
  }
}
try {
  for (const width of [1440, 768, 390, 320]) await testPage(width);
} finally {
  await browser.close();
}
