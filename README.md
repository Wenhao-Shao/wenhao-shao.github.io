# W. Shao Laboratory Website

Source for the W. Shao Laboratory website (wenhao-shao.github.io) — Department of Chemistry, University of Georgia.

## Updating Content

Adding news, team members, research projects, publications, or photos? See **[CONTENT-GUIDE.md](CONTENT-GUIDE.md)** — a step-by-step guide that doesn't require any coding.

## For Developers

- **Pages** live in their own top-level folders (`/home/`, `/about/`, `/news/`, `/research/`, `/publications/`, `/hiring/`, `/facility/`, `/fun/`), each an `index.html`.
- **Content** is data-driven: editable lists in `/data/*.json` (news, people, projects, publications, gallery, nav) are fetched and rendered client-side by the matching `/assets/js/render-*.js` script.
- **Shared layout**: every page includes empty `<div id="site-nav">` / `<div id="site-footer">` placeholders, filled in at runtime by `/assets/js/partials.js` from `/assets/partials/nav.html` and `/assets/partials/footer.html`. Theming (light/dark) is handled by `/assets/js/theme.js`.
- **Styling**: `/assets/css/style.css` holds the layout and the colour/font tokens (light and dark); `/assets/css/effects.css` adds hover motion and the styles used by the effects.
- **Effects**: `/assets/js/fx.js` is the canvas engine (particle fields, perovskite lattice, polarization field, intro spiral, logo reveal); `/assets/js/effects.js` decides what each page uses — the once-per-session spiral intro and full-screen hero on Home, page transitions, scroll-linked reveals and damped wheel scrolling. Both respect `prefers-reduced-motion`. Add `?intro` to the home URL to replay the intro.
- **Preview locally**: `npx serve .` from the repo root, then open the printed local URL (root `/` redirects to `/home/`).
- **Deploy**: GitHub Pages serves the `main` branch directly — pushes to `main` go live within a minute or two, no build step.
