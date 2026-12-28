# jacobcrossley.co.uk

My portfolio site: **[jacobcrossley.co.uk](https://jacobcrossley.co.uk)**

![The night scene: a signpost and a lantern above a mountain lake, under the Milky Way](public/og/night.jpg)

It's one set of work, shown in two ways:

- **[Plain View](https://jacobcrossley.co.uk/plain)** is a simple set of pages, with no JavaScript.
- **[Creative View](https://jacobcrossley.co.uk/night)** is a night scene at Yr Wyddfa (Snowdon). Look up, and the
  work appears as constellations.

I built it with [Claude Code](https://claude.com/claude-code), partly to learn how to get reliable results from AI in an
area I had little familiarity with. The [site's own page](https://jacobcrossley.co.uk/projects/this-website) says more.

## How it works

- **Pages** are static HTML from [Astro](https://astro.build). All the words live in `src/content` as MDX and YAML, and
  a [Zod](https://zod.dev) schema checks every file, so a mistake in the content fails the build.
- **The scene** is [three.js](https://threejs.org) with WebGPU and its shading language (TSL), falling back to WebGL 2.
  A still picture shows first, and the live scene fades in over it.
- **The ground** is drawn in advance from the Welsh Government's 1 m laser scans and Ordnance Survey terrain.
- **The stars** are the Yale Bright Star Catalogue, at their real places for one chosen night. The Milky Way comes from
  ESA's Gaia survey.
- **The moon and aurora** are live: tonight's phase, and the current Kp index through a small Cloudflare Worker.
- **The trail maps** are drawn from open Ordnance Survey data, with the routes from my own GPS tracks. Only simplified
  routes are here, never the recordings.

## How it's checked

- [Vitest](https://vitest.dev) covers the content, the astronomy and the built pages.
- [Playwright](https://playwright.dev) runs the site at laptop and phone sizes, including accessibility checks with axe,
  reduced motion and no JavaScript.
- `?t=`, `?seed=` and `?kp=` in the address fix the time, the randomness and the aurora, so the same link always draws
  the same picture and screenshots can be compared.
- `npm run size` holds the scene to 450 KB of compressed JavaScript, and Lighthouse runs in GitHub Actions.

## Run it

Needs Node 22.23.4 or later.

```sh
npm install
npm run dev       # http://localhost:4321
npm run ci        # lint, types, unit tests, build, and checks on the built pages
npm run test:e2e  # browser tests (first: npx playwright install chromium)
```

My CV isn't in this repository, so its download link and the one browser test for it only work on the live site. The
scripts in `scripts/data` made the pictures and maps from large downloads that aren't here either. The browser tests'
reference screenshots were taken on Windows.

## Where things are

| Folder | What's in it |
|---|---|
| `src/content` | Every word on the site, and the schemas that check it |
| `src/pages`, `src/components`, `src/layouts` | The pages |
| `src/landing`, `src/sky` | Looking up, moving between stars, and the browser history |
| `src/scene` | The three.js scene, its shaders and the astronomy |
| `src/trails` | The routes on the maps |
| `worker` | The Cloudflare Worker: redirects, and the aurora reading |
| `scripts` | Making the data and pictures, and measuring size and speed |
| `tests` | Unit, built-page and browser tests |

Codes such as `SN-3` in comments and tests are requirement numbers: `LS` the landing scene, `LU` looking up, `SN` moving
round the sky, `SKY` the sky itself, `PG` pages, `BW` hobbies, and `SW` the whole site.

## Data and credits

- Contains OS data © Crown copyright and database right 2026.
- Contains Welsh Government information licensed under the Open Government Licence v3.0.
- Milky Way image, adapted: ESA/Gaia/DPAC; A. Moitinho, A. F. Silva, M. Barros, C. Barata, University of Lisbon;
  H. Savietto, Fork Research. [CC BY-SA 3.0 IGO](https://creativecommons.org/licenses/by-sa/3.0/igo/).
- Moon: NASA's Scientific Visualization Studio.

The full list is in [public/scene/CREDITS.md](public/scene/CREDITS.md).
