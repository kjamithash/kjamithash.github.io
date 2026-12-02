# amithash.com

The personal site of Amithash Kankanallu: one static page. Plain HTML, CSS and one
JavaScript module, with no framework, no build step and no third-party requests.
Cloudflare Pages serves it from the root of the default branch, with no build command.
`_headers` sets the security and caching headers. The domain's DNS is on Cloudflare, with `www` redirected to the root.
(`CNAME` and `.nojekyll` remain only until GitHub Pages is switched off, which should wait
until the nameserver change of 2 December 2026 has spread everywhere.)

```
index.html        the page; all text is here, including the link rows
css/site.css      styles, plus the static pattern tiles used without JavaScript
js/site.js        the scroll animation on the stage (canvas)
js/clouds.js      the moving point clouds (WebGL, still-image fallback)
js/boot.js        marks the page as script-capable before first paint
_headers          Cloudflare Pages response headers (security policy, caching)
robots.txt        open to every crawler; sitemap.xml and llms.txt sit beside it
brand/            brand guidelines, logo files and social covers
links.json        the link rows
fonts/            Jost, DM Sans, DM Mono (SIL OFL, see fonts/OFL-NOTE.txt)
img/              portrait (JPEG and WebP, 1x and 2x) and the share image og.png
```

To preview locally: `python3 -m http.server` in this folder, then open
http://localhost:8000/.

## Enable or add a link

1. In `links.json`, set `"enabled": true` on the entry (and fill in `url` if it is empty).
2. Mirror it in `index.html`: copy the LinkedIn `<li>` inside `<ul class="links">` and
   change the `href`, the label and the meta text. The script re-renders the rows from
   `links.json` when it runs, but the HTML copy is what visitors without JavaScript and
   search engines see, so keep the two the same. Disabled entries must not appear in
   the HTML.

## Change the email address

Search `index.html` for `amithash@amithash.com`; it appears once, as both the `mailto:`
link and its text.

## Replace the portrait

Start from a 4:5 image already mapped to the two colours (blue and white). Export
`img/portrait.jpg` (264 x 330), `img/portrait@2x.jpg` (528 x 660) and WebP versions with
the same names (`portrait.webp`, `portrait@2x.webp`). Keep the file names and the page
picks them up.

## How the patterns are made

Both patterns sit on one lozenge grid. The lozenge is W wide and H tall: W = 64 px at
1280 px and wider, 44 px below 720 px, in between linear in the viewport width (rounded
to even px); H = W x 11/8, rounded down. The origin is `ox = 0.75 W`, `oy = 0.6 H`.

- **Weave (stage).** Dots at `(ox + i W, oy + j H)`. Two families of diagonals through
  the half-way points cut the plane into lozenges; those without a dot are tinted white
  at 9 % and carry a gold check (lines joining the midpoints of their edges). Everything
  is drawn at 70 %. `js/site.js` draws it on canvas and animates it with scroll progress
  (noise, then dots, then lines, then gold); with reduced motion it draws the finished
  state once. Without JavaScript, `css/site.css` shows the finished pattern as a repeating SVG
  tile (`.art`).
- **Lining band.** A CSS background tile one lozenge tall (`.band`): the same lattice in
  blue, the lower row tinted, mallige (jasmine) motifs in the upper row and Tudor roses in
  the lower. The tile is positioned with the same `ox`, so every mallige centre sits under
  a column of weave dots.
- The sizes live in the CSS custom properties `--W`, `--H`, `--ox`, `--oy` in
  `css/site.css`; `js/site.js` sets the same values in px on load and on resize, so the
  stage, the band and the animation stay aligned. If you change the formula, change it in
  both places (`metrics()` in `js/site.js`).
- The tiles are inline SVG inside `url("data:image/svg+xml,...")` in `css/site.css`; they
  are readable and can be edited by hand (`%23` stands for `#`).

## Share image and icons

`img/og.png` (1200 x 630) is a screenshot of the finished stage with only the name and
tagline. `favicon.svg` is one tinted lozenge with its gold check; `apple-touch-icon.png`
is the same at 180 px.
