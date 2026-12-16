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
    assert.equal(
      await link("Install with Silicon Apps").getAttribute("href"),
      "https://apps.teamofsilicons.com/apps/silicon-mcp",
    );
    assert.equal(
      await page.locator("#downloads code").textContent(),
      "silicon-apps install silicon-mcp",
    );
    await button("Copy Silicon Apps install command").click();
    await page
      .locator("#downloads")
      .getByText("Copied", { exact: true })
      .waitFor();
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

    const notion = { url: "https://mcp.notion.com/mcp" };
    const git = {
      command: "uvx",
      args: ["mcp-server-git", "--repository", "."],
    };
    const docs = sample.mcpServers.docs;
    const tab = (name) => byName("tab", name);
    const field = (name) => page.getByLabel(name);
    const commands = () => page.locator("#builder pre").last().textContent();
    const activate = async (name, definition) => {
      await tab(name).click();
      assert.equal(await tab(name).getAttribute("aria-selected"), "true");
      assert.equal(await field("Server name").inputValue(), name);
      assert.deepEqual((await config()).mcpServers, { [name]: definition });
      if (definition.url)
        assert.equal(await field("Endpoint URL").inputValue(), definition.url);
      else
        assert.equal(
          await field("Executable").inputValue(),
          definition.command,
        );
    };
    const downloadConfig = async (expected) => {
      const [file] = await Promise.all([
        page.waitForEvent("download"),
        link("Download servers.json").click(),
      ]);
      assert.equal(file.suggestedFilename(), "servers.json");
      assert.deepEqual(JSON.parse(await readFile(await file.path(), "utf8")), {
        mcpServers: expected,
      });
    };
    if (width <= 850) await button("Navigation").click();
    await page
      .locator("header")
      .getByRole("link", { name: "Add an MCP" })
      .click();
    await page.waitForURL(url + "#home/notion");
    await page.locator("#notion").waitFor();
    assert.deepEqual((await config()).mcpServers, { notion });
    await downloadConfig({ notion });
    await field("Setup platform").selectOption("windows");
    await page
      .locator("#notion")
      .getByText(".\\silicon-mcp.exe setup --add-to-path", { exact: true })
      .waitFor();
    await field("Setup platform").selectOption("linux");
    await page
      .locator("#notion")
      .getByText("libsecret-tools", { exact: true })
      .waitFor();
    await field("Setup platform").selectOption("macos");
    assert.match(
      await page.locator("#notion").textContent(),
      /install servers.json --no-mount\nsilicon-mcp auth login notion/,
    );
    const choose = async (id) => {
      await page
        .locator(
          'nav[aria-label="Connection guides"] a[href="#home/' + id + '"]',
        )
        .click();
      await page.locator("#" + id).waitFor();
      await checkLayout();
    };
    await choose("remote");
    assert.deepEqual(await config(), sample);
    await choose("local");
    assert.deepEqual((await config()).mcpServers, { git });
    await downloadConfig({ git });
    assert.match(
      await page.locator("#local").textContent(),
      /git1 git_status --repo_path \./,
    );
    await choose("notion");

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
    await downloadConfig({ docs });
    await button("Copy configuration").click();
    await button("Copy configuration")
      .getByText("Copied", { exact: true })
      .waitFor();
    await page.locator("#builder summary").click();
    await page.getByText("Choose what to save.", { exact: true }).waitFor();
    await page.locator("#builder summary").click();
    assert.equal(await page.getByRole("tab").count(), 3);
    await activate("notion", notion);
    if (width < 736) {
      await button("View export and commands").click();
      assert.equal(
        await page.evaluate(() => document.activeElement.id),
        "server-output",
      );
      await tab("notion").focus();
    }
    assert.equal(await field("Authentication").inputValue(), "oauth");
    assert.equal(
      await commands(),
      "silicon-mcp install servers.json --no-mount\nsilicon-mcp auth login notion\nsilicon-mcp mount notion",
    );
    await page.keyboard.press("ArrowRight");
    assert.equal(await tab("git").getAttribute("aria-selected"), "true");
    assert.deepEqual((await config()).mcpServers, { git });
    await activate("git", git);
    assert.equal(await field("Arguments").inputValue(), git.args.join("\n"));
    await button("All servers (3)").click();
    await downloadConfig({ docs, notion, git });
    assert.equal(
      await commands(),
      "silicon-mcp install servers.json --no-mount\nsilicon-mcp auth login notion\nsilicon-mcp mount docs\nsilicon-mcp mount notion\nsilicon-mcp mount git",
    );
    await activate("docs", docs);
    await button("Add server").click();
    const server4 = { url: "https://learn.microsoft.com/api/mcp" };
    assert.deepEqual((await config()).mcpServers, { server4 });
    assert.equal(await field("Server name").inputValue(), "server4");
    assert.equal(await commands(), "silicon-mcp install servers.json");
    await button("Add server").click();
    const server5 = { url: "https://docs.mcp.cloudflare.com/mcp" };
    assert.deepEqual((await config()).mcpServers, { server5 });
    await button("All servers (5)").click();
    await downloadConfig({ docs, notion, git, server4, server5 });
    await activate("server4", server4);
    await field("Endpoint URL").fill("");
    assert.equal(await link("Download servers.json").count(), 0);
    await activate("git", git);
    await activate("notion", notion);
    await activate("server5", server5);
    await button("All servers (5)").click();
    await button("Edit this server").click();
    assert.equal(await field("Server name").inputValue(), "server4");
    assert.equal(await field("Endpoint URL").inputValue(), "");
    await field("Endpoint URL").fill(notion.url);
    assert.equal(await field("Authentication").inputValue(), "oauth");
    await field("Server name").fill("DoCs");
    await page
      .getByRole("status")
      .filter({ hasText: "Give each server a unique name." })
      .waitFor();
    await field("Server name").fill("local");
    await button("Local · stdio").click();
    await field("Executable").fill("node");
    await field("Arguments").fill("index.js\n--port\n8080");
    const local = { command: "node", args: ["index.js", "--port", "8080"] };
    await button("Remote · HTTPS").click();
    assert.deepEqual((await config()).mcpServers, { local: notion });
    await button("Local · stdio").click();
    await checkLayout();
    await activate("server5", server5);
    await activate("local", local);
    await activate("docs", docs);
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
    await field("Authentication").selectOption("oauth");
    await activate("local", local);
    assert.equal(await commands(), "silicon-mcp install servers.json");
    await button("All servers (5)").click();
    await field("Skip resource and skill snapshots").check();
    await downloadConfig({
      docs: { url: "https://example.com/mcp" },
      notion,
      git,
      local,
      server5,
    });
    assert.match(
      await commands(),
      /install servers.json --no-mount --tools-only\nsilicon-mcp auth login docs\nsilicon-mcp auth login notion\nsilicon-mcp mount docs\nsilicon-mcp mount notion\nsilicon-mcp mount git\nsilicon-mcp mount local\nsilicon-mcp mount server5/,
    );
    await activate("local", local);
    await page.goto(url + "#home/start");
    await button("Windows").click();
    await page.goto(url + "#power-users/builder");
    await page.locator("#builder").waitFor();
    assert.deepEqual((await config()).mcpServers, { local });
    await button("Temporary").click();
    assert.equal(await commands(), ".\\silicon-mcp.exe mount servers.json");
    await activate("docs", { url: "https://example.com/mcp" });
    await field("Authentication").selectOption("env");
    assert.equal(await field("Variable name").inputValue(), "WORK_TOKEN");
    assert.equal(
      await commands(),
      ".\\silicon-mcp.exe mount servers.json --tools-only",
    );
    await activate("local", local);
    assert.equal(await commands(), ".\\silicon-mcp.exe mount servers.json");
    await button("Remove selected server").click();
    assert.deepEqual((await config()).mcpServers, { git });
    await activate("server5", server5);
    await field("Server name").fill("server6");
    await button("Add server").click();
    assert.equal(await field("Server name").inputValue(), "server7");
    assert.ok((await config()).mcpServers.server7.url);
    await page.goto(url + "#home/notion");
    await link("Edit Notion in the builder").click();
    await page.waitForURL(url + "#power-users/builder/notion");
    await page.locator("#builder").waitFor();
    assert.deepEqual((await config()).mcpServers, { notion });
    await field("Endpoint URL").fill("https://example.com/edited");
    await page.goto(url + "#home/notion");
    await link("Edit Notion in the builder").click();
    await tab("notion2").waitFor();
    assert.deepEqual((await config()).mcpServers, { notion2: notion });
    await activate("notion", { url: "https://example.com/edited" });
    await page.goto(url + "#home/notion");
    await link("Edit Notion in the builder").click();
    await page.locator("#builder").waitFor();
    assert.deepEqual((await config()).mcpServers, { notion2: notion });
    await checkLayout();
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
    await page
      .getByText("Diagnose a failed connection", { exact: true })
      .click();
    await page
      .getByText("Login expired or HTTP 401.", { exact: true })
      .waitFor();
    await link("Back to top").click();
    await page.waitForFunction(() => window.scrollY < 2);
    assert.deepEqual(errors, []);
    console.log(
      "Passed at " +
        width +
        "px — navigation, guides, server tabs, drafts, exports, validation and CLI steps",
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
