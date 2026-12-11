# Creation Tools

Live at https://git-for-andy.github.io/creation-tools/ — each tool has its own folder.

## Forme

A browser studio for stylised 3D objects: 16 materials (iridescent, dispersion glass, chrome, fur, carved stone, limestone, neon slime, prism acrylic, holo glass, frosted resin and more), templates, 50 shapes in the Object section's Shape list (including an animated screw and Phillips bit, a worn stone pill stamped on both faces and a bread-bag clip) plus your own uploaded models, an Animation section with 16 motions (turntable, step turn, spin, flip, sway, rock, float, bounce, jelly, pendulum and more), backgrounds, lighting, grain, floor reflections and shadows, plus PNG and seamless-loop video export.

Lives in `forme/`. Open `forme/index.html` through any static web server (it uses ES modules, so opening the file directly from disk won't work), or visit the GitHub Pages site for this repository.

Built on [three.js](https://threejs.org) r170 (MIT), bundled in `forme/lib/`.

## Dazzle

A black-and-white dazzle pattern generator: layered planes, blocks and shards of stripes drawn in perspective over a horizon. Sliders for layout, stripe density and perspective, colour presets and pickers, and PNG export up to 8K or an A2 poster at 300 dpi. A seed and its settings always give the same image at any size.

Lives in `dazzle/`. It is a single self-contained page with no build step; open `dazzle/index.html` directly or through the GitHub Pages site.

## Mirror

Liquid mirror type: typed words or an uploaded image sit upright in the centre and are reflected outward in mirrored, square-cornered frames that melt like liquid. Controls for centre size, ring growth, squareness, straight edges, hourglass, twist and warp, two-tone or original colours, and PNG export at 1× to 4× (up to 4320 × 5400 for a 4:5 poster), rendered in tiles with 16× anti-aliasing.

Lives in `mirror/`. It is a single self-contained WebGL page with no build step; open `mirror/index.html` directly or through the GitHub Pages site.

## Press

Realistic print effects for an image layer and a text layer on top: halftone (mono, duotone or CMYK with GCR, six dot shapes), risograph (grain, dots or lines with misregistration, ink skip, mottle and roller streaks) and dither (error diffusion and ordered methods, with optional colour matching). Up to three riso or process inks, nine paper stocks with tooth, fibres, flecks, crumple and folds, an Inspect loupe that shows the print at full export resolution, and PNG export up to 8000 px or A2 at 300 dpi, tagged with its dpi.

Lives in `press/`. It is a static page with no build step; open `press/index.html` through the GitHub Pages site or any local web server (it uses Web Workers).

## Glass

Glass refraction over an image layer, with a text layer behind or in front of the glass. 16 styles (fluted, reeded, prism ridges, waffle, glass block, honeycomb, bubbles, pyramids, ripple, wave, rain, hammered, flemish, frosted, twist, stacked panes) with cell size, relief, depth, angle, dispersion, sheen, highlights, light angle, frost and tint. Seamless looping motions (slide, drift, sweep, breathe, spin, scale), PNG export up to 8000 px at 300 dpi rendered in tiles, and video export (MP4 or WebM) at 720p, 1080p or 4K.

Lives in `glass/`. It is a static page with no build step; open `glass/index.html` through the GitHub Pages site or any local web server.

## Tube

Analogue video and CRT emulation for an image, a video or a generator, with an SVG logo layer (one colour or its own colours, on the picture or on black, still or in a looping colour-band sweep intro) and a character-generator title on top (WJ-TTL5 style: shadow, outline or box edges, roll and crawl, CRT and pixel fonts). The picture runs through a real signal chain at a real line count: a WJ-AVE5 style mixer with keyed optical feedback (echo spacing, zoom, rotate, hue drift), mosaic, paint, strobe and still; a Rorschach inkblot generator and mirror; a Chroma Crusher colouriser; composite encoding onto a PAL or NTSC colour subcarrier with a PAL delay-line decoder, luma trap and dot crawl, colour bleed, delay, phase error and drift; circuit bending (drag, warp, fold, bit crush, carrier bars); and noise and sync faults (snow, wobble, tracking, head switching, roll, dropouts, interference). The screen adds beam convergence, scanlines, aperture grille, dot, slot, plasma and LED masks, glow, halation and persistence, a tall coloured Flare bloom, per-cell phosphor and LED flicker, with looks for a consumer CRT, Sony PVM, arcade monitor, plasma, LED wall and film screen. 16 presets, including Neon flare and LED flare. PNG export up to 8000 px at 300 dpi, the screen drawn fresh at that size tile by tile, and real-time video export (MP4 or WebM) up to 4K, keeping a clip's sound.

Lives in `tube/`. It is a static page with no build step; open `tube/index.html` through the GitHub Pages site or any local web server.

## Shard

A crystal-star generator printed as a halftone. A faceted core with prism spikes, set by six sliders: Density (how many spikes), Height, Width (from sharp star points to prism columns), Point size (from flat-ended rods to long tips), Coverage (how many spikes show) and Position (the angle it is seen from). Every face is flat shaded onto a five-ink ramp, and each step between inks is a 45° screen of round dots. Six palettes plus your own inks, five papers, three dot sizes or smooth, Spin and Tumble loops, PNG export up to 8000 px at 300 dpi rendered in tiles with the dots scaled to match, and video export (MP4 or WebM) at 720p, 1080p or 4K.

Lives in `shard/`. It is a static page with no build step; open `shard/index.html` through the GitHub Pages site or any local web server.
