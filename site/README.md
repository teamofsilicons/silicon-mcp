# Silicon MCP website

[Overview](https://teamofsilicons.github.io/silicon-mcp/) · [Power users](https://teamofsilicons.github.io/silicon-mcp/#power-users)

Both pages are static. The configuration builder creates JSON in the browser. It never needs an API key or a connection to a running MCP server.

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

The Website workflow builds and checks changes to the site on pull requests. On main, it deploys the resulting `dist/` directory to GitHub Pages. Update the download version in `src/landing-shared.jsx` when publishing new CLI releases.

To regenerate the pixel landscapes, run `npm run artwork`. Their source lives in `scripts/landscape.mjs`. The pre-rendered files in `public/landscape/` ship with the site. Allo is self-hosted under its [font license](public/fonts/allo/OFL.txt).
