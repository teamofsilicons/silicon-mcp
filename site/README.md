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

## Illustration source

The computer and servers are original 3D models rendered into transparent WebP images. They ship as static assets. The monitor display is an SVG drawn in React. The example output is local and never calls a server.

To rebuild the images with Blender 5.0, run these commands from the site directory.

```sh
blender -b --factory-startup --python-exit-code 1 -P scripts/hardware.py -- terminal public/terminal.webp --width 1720 --samples 80
blender -b --factory-startup --python-exit-code 1 -P scripts/hardware.py -- panel public/panel.webp --width 1400 --samples 58
```

If you change the terminal camera or screen position, use the projected corners printed by the script to align the SVG in `src/terminal.jsx`.

Allo is self-hosted under its [font license](public/fonts/allo/OFL.txt).
