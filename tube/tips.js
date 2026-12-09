// Tube setting tips: what each setting does to the picture. Read by tip.js.
window.TIPS = {
  '#play': 'Plays or pauses the signal. Space does the same.',
  '#presets [data-preset]': 'A ready-made look. Your picture and title stay as they are.',

  // Source
  '.line:has(#samples) > span': 'Built-in test pictures. Drop or paste your own image or video anywhere.',
  '#open2': 'Choose an image or video from your device.',
  '#vidPlay': 'Pauses or plays your video clip, while the screen effects keep running.',
  '.line:has([data-k="src.fit"]) > span': 'How the picture sits on the screen.',
  '[data-k="src.fit"] [data-v="fill"]': 'Crops the picture so it covers the whole screen.',
  '[data-k="src.fit"] [data-v="fit"]': 'Shows the whole picture, with black around it.',
  'label[for="r-src-zoom"]': 'Enlarges or shrinks the picture.',
  'label[for="r-src-x"]': 'Slides the picture left or right.',
  'label[for="r-src-y"]': 'Slides the picture up or down.',
  'label[for="r-src-bright"]': 'Makes the picture lighter or darker before it goes into the signal.',
  'label[for="r-src-contrast"]': 'Pushes lights and darks further apart, or flattens them.',
  'label[for="r-src-sat"]': 'Makes the picture\'s colours more vivid, or drains them.',

  // Titler
  '.chk:has([data-k="txt.show"])': 'Adds a title over the picture, like a character generator. It goes through the signal and screen like everything else.',
  'label[for="font"]': 'The typeface for the title.',
  '.line:has(#tcol) > span:first-child': 'The colour of the title.',
  '.line:has([data-k="txt.edge"]) > span': 'What sits behind each letter: a drop shadow, an outline, or a solid box.',
  '.line:has([data-k="txt.scroll"]) > span': 'Whether the title stays still, rolls up like credits, or crawls sideways like a news ticker.',
  'label[for="r-txt-size"]': 'How big the title is.',
  'label[for="r-txt-track"]': 'Spreads the letters apart or squeezes them together.',
  'label[for="r-txt-lead"]': 'The space between lines of the title.',
  'label[for="r-txt-x"]': 'Moves the title left or right.',
  'label[for="r-txt-y"]': 'Moves the title up or down.',
  'label[for="r-txt-speed"]': 'How fast the title rolls or crawls.',

  // Logo
  '.chk:has([data-k="logo.show"])': 'Puts your SVG logo on the screen. It goes through the signal, flare and screen like everything else.',
  '#openLogo': 'Choose an SVG logo from your device. You can also drop one anywhere.',
  '#sampleLogo': 'Uses a built-in lightning bolt, to try the effects before you have a logo.',
  '.line:has([data-k="logo.paint"]) > span': 'Fill the whole logo with one bright colour, or keep the colours it was drawn with.',
  '.line:has(#lcol) > span': 'The colour the logo is filled with.',
  '.line:has([data-k="logo.bg"]) > span': 'What is behind the logo: the picture from Source, or plain black so only the logo glows.',
  'label[for="r-logo-size"]': 'How big the logo is. At 100% it fills the screen\'s height or width.',
  'label[for="r-logo-x"]': 'Moves the logo left or right. You can also drag it on the screen.',
  'label[for="r-logo-y"]': 'Moves the logo up or down. You can also drag it on the screen.',
  'label[for="r-logo-rot"]': 'Turns the logo.',

  // Mixer
  '.line:has([data-k="mix.fb"]) > span': 'Loops the picture back into itself, like a camera pointed at its own monitor. Each mode blends the echoes differently.',
  'label[for="r-mix-amt"]': 'How strongly the echoes show.',
  'label[for="r-mix-step"]': 'How many frames apart the echoes are. Higher spreads them into a visible trail of copies.',
  'label[for="r-mix-zoom"]': 'Makes each echo slightly bigger or smaller, so they tunnel inwards or burst outwards.',
  'label[for="r-mix-rot"]': 'Turns each echo slightly, so the trail spirals.',
  'label[for="r-mix-dx"]': 'Shifts each echo sideways, so the trail streams left or right.',
  'label[for="r-mix-dy"]': 'Shifts each echo up or down, so the trail streams vertically.',
  'label[for="r-mix-hue"]': 'Changes the colour of each echo a little, so trails cycle through the rainbow.',
  'label[for="r-mix-decay"]': 'How long echoes last before fading. Higher leaves long, lingering trails.',
  'label[for="r-mix-key"]': 'How dark a part must be for the echoes to show through it, in Key mode.',
  '.chk:has([data-k="mix.neg"])': 'Turns the picture into a negative.',
  '.chk:has([data-k="mix.mono"])': 'Drains the colour, leaving black and white.',
  '.chk:has([data-k="mix.still"])': 'Freezes the frame, while echoes and noise keep moving.',
  'label[for="r-mix-mosaic"]': 'Breaks the picture into big square blocks.',
  'label[for="r-mix-paint"]': 'Reduces the picture to a few flat levels of colour, like a posterised paint effect.',
  'label[for="r-mix-strobe"]': 'Holds each frame for a while before jumping to the next, for a jerky, stuttering motion.',

  // Rorschach
  '.line:has([data-k="ror.mode"]) > span': 'A generator of slowly morphing ink-blot shapes. It can replace the picture, glow over it, or cut it out as a mask.',
  '.line:has([data-k="ror.mirror"]) > span': 'How the ink blots are mirrored, for that symmetrical ink-blot test look.',
  'label[for="r-ror-scale"]': 'How big the blots are.',
  'label[for="r-ror-speed"]': 'How fast the blots morph and flow.',
  'label[for="r-ror-detail"]': 'How ragged and intricate the blot edges are.',
  'label[for="r-ror-ink"]': 'How much of the screen is filled with ink.',
  'label[for="r-ror-soft"]': 'How soft the blot edges are, from hard cut-outs to blurry fades.',

  // Chroma Crusher
  '.line:has(#pals) > span': 'The colour scheme the picture\'s brightness is mapped onto.',
  'label[for="r-crush-amt"]': 'How much of the palette colour replaces the original colours.',
  'label[for="r-crush-bands"]': 'How many flat steps of colour the brightness is split into. Fewer gives bold, poster-like bands.',
  'label[for="r-crush-cycle"]': 'Makes the colour bands flow through the picture over time.',
  'label[for="r-crush-hold"]': 'Smears the colour into wide blocks, so it lags behind the sharp outlines.',

  // Signal
  '.line:has([data-k="sig.std"]) > span': 'The colour TV system. PAL and NTSC each smear and fringe colour in their own way.',
  '.line:has([data-k="sig.dec"]) > span': 'How a PAL set hides colour errors: by fading the colour, or by showing them as horizontal bars.',
  '.line:has([data-k="sig.lines"]) > span': 'How many lines make up the picture. Fewer lines look softer, blockier and more retro.',
  'label[for="r-sig-luma"]': 'How sharp the black-and-white detail is.',
  'label[for="r-sig-chroma"]': 'How much colour detail survives. Low makes colours soft and bleed past their edges.',
  'label[for="r-sig-cdelay"]': 'Shifts the colour sideways against the picture, so it sits beside its outlines, like a worn VHS tape.',
  'label[for="r-sig-sat"]': 'How strong the colours come through the signal.',
  'label[for="r-sig-hue"]': 'Turns all the colours round the colour wheel, like the tint knob on an old TV.',
  'label[for="r-sig-phase"]': 'Throws the colour timing off, causing colour shifts, faded colour or bars, depending on the standard and decoder.',
  'label[for="r-sig-trap"]': 'Cleans up the shimmer where colour leaks into fine detail. Low lets crawling dot patterns show on edges.',
  'label[for="r-sig-ghost"]': 'A faint delayed copy of the picture to the right, like a bad aerial reception.',
  'label[for="r-sig-drift"]': 'Colour that slowly wanders and shifts down the picture.',
  'label[for="r-sig-hum"]': 'A soft dark band that slowly rolls up the screen, from mains interference.',

  // Circuit bend
  'label[for="r-bend-amt"]': 'How strongly the circuit-bending glitches act. Nothing below happens at 0.',
  'label[for="r-bend-thr"]': 'How bright something must be to glitch. Lower lets more of the picture break up.',
  'label[for="r-bend-drag"]': 'Bright rows tear and slide sideways across the frame.',
  'label[for="r-bend-warp"]': 'Bright shapes bend and ripple horizontally.',
  'label[for="r-bend-fold"]': 'The brightest parts fold back over into dark, like an overloaded signal.',
  'label[for="r-bend-bits"]': 'Cuts the signal into a few hard steps, for harsh banding.',
  'label[for="r-bend-stripes"]': 'Diagonal moving bars over coloured areas, as the colour carrier breaks through.',

  // Noise and sync
  'label[for="r-noise-snow"]': 'Dancing white static over the picture.',
  'label[for="r-noise-wobble"]': 'Lines jitter side to side as the sync struggles to lock on.',
  'label[for="r-noise-track"]': 'A band of torn, noisy lines that drifts across the picture, like a mistracked VHS.',
  'label[for="r-noise-head"]': 'A ragged, bent strip at the bottom of the frame, where a VHS head switches.',
  'label[for="r-noise-roll"]': 'The whole picture slips and rolls upwards, like a TV losing its vertical hold.',
  'label[for="r-noise-drop"]': 'Short white streaks where the tape lost its signal.',
  'label[for="r-noise-herr"]': 'Fine diagonal ripples across the picture, from radio interference.',

  // Screen
  '#looks [data-look]': 'A ready-made display type. It sets the mask, scanlines, curvature and glow.',
  '.line:has([data-k="scr.mask"]) > span': 'The pattern of coloured phosphors or pixels the picture is built from. Visible up close.',
  'label[for="r-scr-maskAmt"]': 'How visible the phosphor or pixel pattern is.',
  'label[for="r-scr-pitch"]': 'How big the phosphors or pixels are.',
  'label[for="r-scr-scan"]': 'How dark the gaps between scanlines are.',
  'label[for="r-scr-sharp"]': 'How crisp the pixels are. Low gives a soft, blended CRT look.',
  'label[for="r-scr-curve"]': 'Bulges the screen outwards with rounded corners, like a picture tube.',
  'label[for="r-scr-vign"]': 'Darkens the corners and edges of the screen.',
  'label[for="r-scr-black"]': 'Lifts black to a dull grey, like a CRT that is switched on but showing nothing.',
  'label[for="r-scr-flicker"]': 'A slight flicker in brightness from frame to frame.',
  'label[for="r-scr-grain"]': 'Fine noise over the screen surface.',
  'label[for="r-scr-cellFlick"]': 'Each phosphor or LED flickers on its own, frame by frame, with the odd one flaring bright. Best seen with a big mask pitch.',
  'label[for="r-scr-cellVar"]': 'Some phosphors or LEDs are dimmer than others, and a few are nearly dead, like a well-used screen.',
  '.chk:has([data-k="scr.interlace"])': 'Draws odd and even lines on alternate frames, so moving things comb and shimmer.',

  // Beam convergence
  'label[for="r-beam-rx"]': 'Moves the red picture left or right, so red fringes appear on the edges.',
  'label[for="r-beam-ry"]': 'Moves the red picture up or down.',
  'label[for="r-beam-bx"]': 'Moves the blue picture left or right, so blue fringes appear on the edges.',
  'label[for="r-beam-by"]': 'Moves the blue picture up or down.',
  'label[for="r-beam-edge"]': 'Makes the red and blue drift further apart towards the screen edges, like an ageing tube.',

  // Glow and halation
  'label[for="r-glow-glow"]': 'A soft bloom around bright parts of the picture.',
  'label[for="r-glow-hal"]': 'A wide, faint haze around highlights, as light scatters in the glass of the tube.',
  'label[for="r-glow-radius"]': 'How far the glow and halation spread.',
  'label[for="r-glow-persist"]': 'Bright things leave a fading trail as they move, like slow phosphor.',

  // Flare
  'label[for="r-flare-amt"]': 'How strongly everything bright blooms into a coloured haze, like neon through a misty screen.',
  'label[for="r-flare-h"]': 'How far the bloom reaches up and down.',
  'label[for="r-flare-w"]': 'How far the bloom reaches sideways. Keep it low for the tall streaks of light.',
  'label[for="r-flare-fall"]': 'How slowly the bloom fades with distance. Higher lets the glow travel further across the screen.',
  'label[for="r-flare-core"]': 'Makes the brightest parts burn hotter, so they look lit from inside.',
  'label[for="r-flare-sat"]': 'How coloured the bloom is. Low gives a white haze; high gives rich, tinted light.',
  'label[for="r-flare-haze"]': 'A faint wash of colour that fills the dark parts of the screen.',
  'label[for="r-flare-flick"]': 'Makes the bloom pulse slightly from frame to frame while playing.',

  // Canvas and export
  'label[for="fmt"]': 'The proportions of the screen.',
  'label[for="size"]': 'How many pixels the downloaded PNG has. The screen is redrawn at that size, so scanlines and mask stay sharp.',
  '#dl': 'Saves the current frame as a PNG.',
  'label[for="vsize"]': 'The resolution of the recorded video.',
  'label[for="vlen"]': 'How long the recorded video is.',
  '.chk:has(#snd)': 'Includes your video\'s sound in the recording.',
  '#vid': 'Records the screen as a video. It records in real time, so it takes as long as the video.',
};
