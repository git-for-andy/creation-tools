# Creation Tools

Seven static browser tools (Forme, Dazzle, Mirror, Press, Glass, Tube, Shard) and a landing page, served from GitHub Pages and published as Claude artifacts. Each tool lives in its own folder and runs without a server.

## UI rules

- The UI uses the daisyUI dark theme only (`data-theme="dark"` on `<html>`, `themes: dark --default` in `src/ui.css`).
- Each tool has its own colour, taken from the dark theme's brighter colours and used as its `primary`. `data-app` on `<html>` picks it (rules in `src/ui.css`): Forme `primary` (purple, the theme's own), Dazzle `warning` (amber), Mirror `success` (green), Press `error` (coral red), Glass `info` (sky blue), Tube `secondary` (pink), Shard `accent` (teal). Its favicons (`favicon.svg`, `favicon-32.png`, `apple-touch-icon.png`) are that colour with the tool's letter in Allo Bold, in the colour's `-content` colour.
- The UI font is Allo (variable "Friendly" cut, SIL Open Font License), with tabular figures. `src/allo.woff2` and `src/Allo-OFL.txt` are copied into every app by the build. Fonts the tools offer for the picture itself are content and are not changed.
- Use daisyUI classes and semantic colours (`base-100`, `base-200`, `base-content`, `primary`) instead of hand-written colours.
- Change styling only. Don't change routes, data handling or behaviour.

## Styles and build

- `src/ui.css` is the single Tailwind v4 + daisyUI entry for every app. Shared app-shell styles live there too.
- `npm run build` builds it once and copies the result to `ui.css` in each app folder and at the root. Those built files are committed, because Pages and the artifacts serve plain static files. Run the build after any change to markup classes or `src/ui.css`, before publishing.
- `npm run dev` rebuilds `build/ui.css` on every change; run `npm run build` to copy it into the apps.
- Shared layout classes (`.stage`, `.ph`, `.row`, `.tooldock`, …) live in `src/ui.css`; each app keeps only its own few rules in its `<style>` block, written with daisyUI colour variables (`var(--color-base-200)` and so on). daisyUI already has a `.dock` class, so the tools' bottom bar is `.tooldock`.
- Colours inside the canvas or WebGL output (samples, inks, palettes, swatches) are content, not UI, and are not themed.
