// Forme setting tips: what each setting does to the render. Read by tip.js.
window.TIPS = {
  // Header
  '#play': 'Plays or pauses the animation. Space does the same.',
  '#speedL': 'How fast the animation plays in the preview. Recordings always loop cleanly.',
  'label[for="fill"]': 'How much of the frame the shape fills.',
  '.chk:has(#autofit)': 'Rescales the view whenever you change the shape, so it never spills out of the frame.',
  '.pbar:has(#look) > .pl0': 'How the shape is drawn: clean, low-resolution, or screen-printed.',
  '#look [data-v="sharp"]': 'A clean, full-resolution render.',
  '#look [data-v="lofi"]': 'Drawn small and stretched back up, for a soft, smeared, low-resolution look.',
  '#look [data-v="stipple"]': 'Screen-printed look: flat colour, inked outline, and shading drawn in tiny dots.',
  '#look [data-v="dither"]': 'Screen-printed look with shading drawn in a pixel dither pattern instead of dots.',
  'label[for="dot"]': 'How big the stipple dots or dither pixels are.',
  '#gizmo [data-m="translate"]': 'Drag the arrows on the selected object to move it.',
  '#gizmo [data-m="rotate"]': 'Drag the rings on the selected object to rotate it.',
  '#gizmo [data-m="scale"]': 'Drag the handles on the selected object to resize it.',

  // Style
  '#styles [data-s]': 'A complete look: finish, lighting, background and grain together. Your shapes stay as they are.',

  // Create
  '#create': 'Builds a shape from your description, adding it to the scene.',
  '#createNew': 'Clears the scene and builds a fresh one from your description.',
  '.chk:has(#useAI)': 'Lets Claude interpret the prompt, so you can describe shapes more freely.',
  '#tpls [data-t]': 'A ready-made scene. Replaces what is on the canvas.',

  // Object
  'label[for="e-shape"]': 'The 3D form of the selected object.',
  'label[for="e-finish"]': 'The material the object is made of: glass, chrome, stone, fur and so on.',
  'label[for="e-color"]': 'Tints the object\'s material.',
  'label[for="e-fx"]': 'The finish\'s own special effect, such as the rainbow split of glass or the roughness of steel. Its name changes with the finish.',
  'label[for="e-amount"]': 'A control for this particular shape, such as how much a blob wobbles. Its name changes with the shape.',
  'label[for="e-thick"]': 'A second control for this particular shape, such as how lumpy or thick it is. Its name changes with the shape.',
  '#e-reroll': 'Randomises the shape\'s details while keeping its type and finish.',
  'label[for="e-size"]': 'How big the object is.',
  'label[for="e-pos0"]': 'Moves the object left or right.',
  'label[for="e-pos1"]': 'Moves the object up or down.',
  'label[for="e-pos2"]': 'Moves the object towards or away from the camera.',
  'label[for="e-rot0"]': 'Tips the object forwards or backwards.',
  'label[for="e-rot1"]': 'Turns the object left or right.',
  'label[for="e-rot2"]': 'Rolls the object clockwise or anticlockwise.',

  // Animation
  '#motions [data-v="turn"]': 'Turns smoothly round, like on a record player.',
  '#motions [data-v="step"]': 'Turns in steps, pausing at each one.',
  '#motions [data-v="spin"]': 'Spins quickly round.',
  '#motions [data-v="flip"]': 'Flips over end to end.',
  '#motions [data-v="sway"]': 'Swings gently from side to side.',
  '#motions [data-v="rock"]': 'Rocks back and forth like a rocking chair.',
  '#motions [data-v="float"]': 'Bobs gently up and down.',
  '#motions [data-v="spinfloat"]': 'Turns round while bobbing up and down.',
  '#motions [data-v="bounce"]': 'Bounces up and lands with a squash.',
  '#motions [data-v="jelly"]': 'Wobbles and squishes like jelly.',
  '#motions [data-v="pulse"]': 'Swells and shrinks like a heartbeat.',
  '#motions [data-v="wobble"]': 'Wobbles like a coin settling on a table.',
  '#motions [data-v="tumble"]': 'Tumbles over on more than one axis.',
  '#motions [data-v="orbit"]': 'Circles round the middle of the frame.',
  '#motions [data-v="pendulum"]': 'Swings from the top like a pendulum.',
  '#motions [data-v="none"]': 'No movement.',
  '#dirRow .lbl': 'Which way the shape turns.',
  '#cycRow .lbl': 'How many times the motion repeats in one loop. More cycles look faster.',
  '#axisRow .lbl': 'Which way the shape flips or spins.',
  'label[for="tilt"]': 'Tips the shape towards or away from you while it turns.',
  'label[for="loop"]': 'How many seconds one full loop takes before it repeats.',
  'label[for="orbit"]': 'Moves the camera round the shape as well, for a sweeping view.',

  // Background
  '#bgPresets [data-i]': 'A ready-made background.',
  'label[for="bgMode"]': 'The kind of background: a solid colour, a gradient or a glow.',
  'label[for="bg1"], label[for="bg2"], label[for="bg3"]': 'A colour in the background.',
  'label[for="floor"]': 'Puts a floor under the shape, with a soft shadow, a glossy reflection, or both.',
  'label[for="floorOp"]': 'How strong the floor\'s shadow or reflection is.',
  'label[for="floorY"]': 'How far below the shape the floor sits.',

  // Lighting
  'label[for="exposure"]': 'Overall brightness, like a camera\'s exposure.',
  'label[for="envI"]': 'How strongly the surroundings reflect in shiny and glassy surfaces.',
  'label[for="envRot"]': 'Turns the surroundings round, moving where reflections and highlights fall.',
  'label[for="key"]': 'Adds a strong direct light for crisp highlights and shading.',
  'label[for="keyEl"]': 'How high the key light sits, from low and dramatic to overhead.',
  '.chk:has(#shadows)': 'The key light casts shadows on the shape and floor.',
  'label[for="glow"]': 'A soft bloom around the brightest parts.',
  'label[for="glowThr"]': 'How bright something must be to glow. Lower makes more of the shape glow.',
  'label[for="glowR"]': 'How far the glow spreads.',
  '.chk:has(#sparkles)': 'Little star-shaped glints on the brightest highlights.',
  '#styleLight': 'Puts the lighting and grain back to how the style set them.',

  // Grain
  'label[for="grain"]': 'Film-like noise over the whole image.',
  'label[for="gsize"]': 'How coarse the grain is.',
  '.chk:has(#gcol)': 'Uses coloured specks instead of grey.',
  'label[for="vig"]': 'Darkens the corners and edges of the frame.',

  // Framing and export
  'label[for="fmt"]': 'The shape and pixel size of the canvas.',
  'label[for="quality"]': 'How detailed the preview is while you work. Lower is faster on slow devices. Exports always use full quality.',
  'label[for="pngScale"]': 'Multiplies the canvas size for the downloaded PNG.',
  '.chk:has(#incBg)': 'Turn off for a transparent PNG with only the shape.',
  '#png': 'Saves the current frame as a PNG.',
  'label[for="rlen"]': 'How long the recorded video is.',
  '#vid': 'Records the animation as a video. It records in real time, so it takes as long as the video.',
};
