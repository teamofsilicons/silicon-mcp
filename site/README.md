# Silicon MCP website

[Overview](https://mcp.teamofsilicons.com/) · [Power users](https://mcp.teamofsilicons.com/#power-users)

Both pages are static. The [connection guide](https://mcp.teamofsilicons.com/#home/notion) includes Notion OAuth, a public Streamable HTTP endpoint and a local Git server. Each example uses the same configuration generator as the [builder](https://mcp.teamofsilicons.com/#power-users/builder).

The builder creates JSON in the browser. It never needs an API key or a connection to a running MCP server. Server tabs keep separate edits, validation and command settings in memory until reload. The combined export has its own settings and checks every server. Only the CLI connects to a server or opens the OAuth sign-in flow.

## Development

Use Node.js 22 and npm. Run these commands from this directory.

```sh
npm ci
npm run dev
```

For a production check, install Chrome and run the following commands.

```sh
npm run build
npm run preview -- --host 127.0.0.1 --port 4177 --strictPort
```

Run `npm test` from another terminal in this directory. Set `BASE_URL` to test a different preview or the live site. Include the trailing slash.

## Publishing

The Vercel project `silicon-mcp` builds the `site` directory from main for [mcp.teamofsilicons.com](https://mcp.teamofsilicons.com/). Silicon Apps links to the [local interface reference](https://mcp.teamofsilicons.com/interface-api.md) in `public/interface-api.md`.

The Website workflow builds and checks changes to the site on pull requests. On main, it deploys the resulting `dist/` directory to [GitHub Pages](https://teamofsilicons.github.io/silicon-mcp/). Update the download version in `src/landing-shared.jsx` when publishing new CLI releases.

## Illustration source

The computer and servers are original 3D models rendered into transparent WebP images. They ship as static assets. The monitor display is an SVG drawn in React. The example output is local and never calls a server.

To rebuild the images with Blender 5.0, run these commands from the site directory.

```sh
blender -b --factory-startup --python-exit-code 1 -P scripts/hardware.py -- terminal public/terminal.webp --width 1720 --samples 80
blender -b --factory-startup --python-exit-code 1 -P scripts/hardware.py -- panel public/panel.webp --width 1400 --samples 58
```

If you change the terminal camera or screen position, use the projected corners printed by the script to align the SVG in `src/terminal.jsx`.

Allo is self-hosted under its [font license](public/fonts/allo/OFL.txt).
