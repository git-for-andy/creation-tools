// Copies the built stylesheet into every app folder and the site root, so each app stays a plain static folder.
const fs = require('fs'), path = require('path');
const root = path.join(__dirname, '..'), built = path.join(root, 'build', 'ui.css');
for (const dir of ['.', 'forme', 'dazzle', 'mirror', 'press', 'glass', 'tube', 'shard']) {
  fs.copyFileSync(built, path.join(root, dir, 'ui.css'));
  fs.copyFileSync(path.join(root, 'src', 'allo.woff2'), path.join(root, dir, 'allo.woff2'));
  fs.copyFileSync(path.join(root, 'src', 'Allo-OFL.txt'), path.join(root, dir, 'Allo-OFL.txt'));
}
console.log('ui.css and the Allo font copied to the root and 7 apps');
