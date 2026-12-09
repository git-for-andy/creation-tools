// Press setting tips: what each setting does to the print. Read by tip.js.
window.TIPS = {
  // Print method
  '#mode [data-v="halftone"]': 'Prints the picture as a grid of dots that grow and shrink, like a newspaper or comic.',
  '#mode [data-v="riso"]': 'Prints in one to three bright spot inks with grainy texture, like a risograph.',
  '#mode [data-v="dither"]': 'Breaks the picture into single pixels of solid ink, like an early computer screen.',
  '#looks [data-look]': 'A ready-made combination of print method, inks and paper. Your image and text stay as they are.',

  // Image
  '.chk:has([data-k="img.show"])': 'Prints the picture. Turn it off to print only the text.',
  '#open2': 'Choose an image from your device to print.',
  '#rmImg': 'Goes back to the built-in sample picture.',
  '.line:has([data-k="img.fit"]) > span': 'How the picture sits on the page.',
  '[data-k="img.fit"] [data-v="fill"]': 'Crops the picture so it covers the whole page.',
  '[data-k="img.fit"] [data-v="fit"]': 'Shows the whole picture, leaving paper around it.',
  'label[for="r-img-zoom"]': 'Enlarges or shrinks the picture.',
  'label[for="r-img-x"]': 'Slides the picture left or right.',
  'label[for="r-img-y"]': 'Slides the picture up or down.',
  'label[for="r-img-bright"]': 'Makes the picture lighter or darker, so it prints with less or more ink.',
  'label[for="r-img-contrast"]': 'Pushes lights and darks further apart, for punchier or flatter prints.',
  'label[for="r-img-mid"]': 'Lightens or darkens the middle tones while keeping the brightest and darkest parts.',
  'label[for="r-img-sat"]': 'Makes colours more vivid or drains them. Matters most in CMYK and colour dithering.',
  '.chk:has([data-k="img.invert"])': 'Swaps light and dark, so ink goes where the picture was light.',

  // Text
  '.chk:has([data-k="txt.show"])': 'Adds text to the print.',
  'label[for="font"]': 'The typeface for the text.',
  '.line:has([data-k="txt.print"]) > span': 'How the text is printed: screened like the picture, as solid ink, or cut out to show the paper.',
  '.line:has(#tcol) > span:first-child': 'Which ink the text is printed in.',
  '.line:has([data-k="txt.align"]) > span': 'Lines up multiple lines of text on the left, centre or right.',
  'label[for="r-txt-size"]': 'How big the text is.',
  'label[for="r-txt-track"]': 'Spreads the letters apart or squeezes them together.',
  'label[for="r-txt-lead"]': 'The space between lines of text.',
  'label[for="r-txt-x"]': 'Moves the text left or right. You can also drag it on the page.',
  'label[for="r-txt-y"]': 'Moves the text up or down. You can also drag it on the page.',
  'label[for="r-txt-rot"]': 'Tilts the text.',

  // Halftone screen
  '.line:has([data-k="ht.set"]) > span': 'How many inks make up the dots: one, two, or full-colour cyan, magenta, yellow and black.',
  '.line:has([data-k="ht.shape"]) > span': 'The shape of each halftone dot. Lines and crosses give an engraved look.',
  'label[for="r-ht-cell"]': 'How big the dot grid is. Small looks like fine print; large gives bold pop-art dots.',
  'label[for="r-ht-angle"]': 'Turns the dot grid. Each colour in CMYK sits at its own angle from here.',
  'label[for="r-ht-gain"]': 'Makes the dots spread and swell, as ink soaks into the paper, so the print looks darker and heavier.',
  'label[for="r-ht-rough"]': 'Roughens the edges of each dot, like ink on cheap absorbent paper.',
  'label[for="r-ht-gcr"]': 'How much of the darkness is printed in black instead of mixed from the colours. Higher looks cleaner and less muddy.',

  // Riso screen
  '.line:has([data-k="riso.screen"]) > span': 'The texture the riso inks are printed with: fine grain, dots or lines.',
  'label[for="r-riso-grain"]': 'How coarse the riso grain is.',
  'label[for="r-riso-cell"]': 'How big the riso dots or lines are.',
  'label[for="r-riso-angle"]': 'Turns the riso dots or lines.',
  'label[for="r-riso-streaks"]': 'Faint stripes across the print where the drum laid ink unevenly.',

  // Dither
  'label[for="algo"]': 'The method used to scatter the pixels. Each gives its own texture of dots and worms.',
  'label[for="r-dith-px"]': 'How big each dithered pixel is. Larger looks chunkier and more retro.',
  'label[for="r-dith-bias"]': 'Where the cut between ink and paper falls. Moves the whole print lighter or darker.',
  'label[for="r-dith-amount"]': 'How much of each pixel\'s error spreads to its neighbours. Low gives flat posterised areas; high gives fine, busy texture.',
  '.chk:has([data-k="dith.serp"])': 'Scans alternate rows in opposite directions, breaking up diagonal streaks in the pattern.',
  '.chk:has([data-k="dith.color"])': 'Dithers using colours picked from the image instead of only the inks.',

  // Inks
  '.line:has([data-k="nInk"]) > span': 'How many inks the print uses.',
  '#inks select': 'Which ink this layer is printed in.',
  '#inks .dens label': 'How solid this ink prints. Lower lets more paper show through.',
  'label[for="r-misreg"]': 'Shifts each ink slightly out of line, so colours overlap with offset edges.',
  'label[for="r-inkTex"]': 'Uneven patches in the ink, where it went on heavier or lighter.',
  'label[for="r-mottle"]': 'Soft blotchy variation across solid areas of ink.',

  // Paper
  '.line:has(#papers) > span:first-child': 'The colour of the paper.',
  'label[for="r-paper-tex"]': 'The grain of the paper surface, showing through the ink.',
  'label[for="r-paper-fibres"]': 'Fine fibres visible in the paper.',
  'label[for="r-paper-flecks"]': 'Small dark specks, like recycled paper.',
  'label[for="r-paper-crumple"]': 'Creases and wrinkles, as if the sheet was crumpled and smoothed out.',
  '.line:has([data-k="paper.folds"]) > span': 'Fold lines across the sheet, with light and shadow along each crease.',
  '#reseed': 'A fresh sheet: new fibres, grain, folds and misregistration.',

  // Canvas and export
  'label[for="fmt"]': 'The proportions of the page.',
  'label[for="size"]': 'How many pixels the downloaded PNG has. The print is redrawn at that size, so dots and grain stay sharp.',
  '#dl': 'Saves the print as a PNG at the chosen size.',
};
