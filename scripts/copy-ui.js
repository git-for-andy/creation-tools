// Copies the built stylesheet into every app folder and the site root, so each app stays a plain static folder.
const fs = require('fs'), path = require('path');
const root = path.join(__dirname, '..'), built = path.join(root, 'build', 'ui.css');
for (const dir of ['.', 'forme', 'dazzle', 'mirror', 'press', 'glass', 'tube']) fs.copyFileSync(built, path.join(root, dir, 'ui.css'));
console.log('ui.css copied to the root and 6 apps');
