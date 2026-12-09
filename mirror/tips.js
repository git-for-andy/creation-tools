// Mirror setting tips: what each setting does to the picture. Read by tip.js.
window.TIPS = {
  '#png': 'Saves the poster as a PNG at the chosen size and scale.',
  '#rand': 'Gives the liquid warp a new random shape.',
  '[data-mode="0"]': 'Turns the picture into two flat colours, the ground and the ink.',
  '[data-mode="1"]': 'Keeps the colours of your text or image as they are.',

  // Text
  'label[for="font"]': 'The typeface for the text.',
  'label[for="fit"]': 'Stretch to fill makes every line the same width; Natural keeps each line its own length.',
  'label[for="tsize"]': 'How much of the centre the block of text fills.',
  'label[for="twidth"]': 'How wide the lines of text are.',
  'label[for="lh"]': 'The space between lines of text.',

  // Image
  'label[for="file"]': 'Add a picture to mirror, instead of or as well as the text.',
  '#clearImg': 'Takes the picture away, leaving only the text.',
  'label[for="izoom"]': 'Enlarges or shrinks the picture inside the frames.',
  '.chk:has(#showText)': 'Puts the text on top of the picture, so both are mirrored together.',

  // Mirror frames
  'label[for="center"]': 'How big the first, central copy is. Smaller makes more rings fit before the edge.',
  'label[for="growth"]': 'How quickly the rings get bigger towards the edge. Higher makes them widen sharply; lower keeps them even.',
  'label[for="square"]': 'The shape of the frames, from round to square.',
  'label[for="straight"]': 'Keeps the frame edges straight while the warp bends what is inside them.',
  'label[for="hour"]': 'Pinches the frames in the middle, like an hourglass.',
  'label[for="swirl"]': 'Twists the rings round, more towards the edge, like a whirlpool.',

  // Liquid warp
  'label[for="warp"]': 'How much the frames melt and wobble, like a reflection in moving liquid.',
  'label[for="wscale"]': 'The size of the wobbles. Low gives big, slow bends; high gives small, busy ripples.',
  'label[for="calm"]': 'Keeps the middle still and lets the warp build up towards the edges.',

  // Colour
  '#sw [data-i]': 'A ready-made pair of ground and ink colours.',
  'label[for="bg"]': 'The background colour in two-tone mode.',
  'label[for="fg"]': 'The colour of the text and shapes in two-tone mode.',
  'label[for="sharp"]': 'How crisp the edge between the two colours is. Low is soft and blurry; high is hard and graphic.',

  // Export
  'label[for="aspect"]': 'The shape of the poster and its pixel size at 1×.',
  'label:has(+ #scale)': 'Multiplies the pixel size of the saved PNG, for printing or big screens.',
};
