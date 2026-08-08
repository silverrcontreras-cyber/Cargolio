import fs from 'fs';
import path from 'path';

const root = '/tmp/cc-agent/68309235/project';
const files = require('child_process').execSync('grep -rl "shadow-\\[" src/', { cwd: root, encoding: 'utf-8' }).trim().split('\n').filter(Boolean);

let totalReplaced = 0;

for (const f of files) {
  const fp = path.join(root, f);
  let content = fs.readFileSync(fp, 'utf-8');
  let modified = false;

  content = content.replace(/shadow-\[([^\]]*)\]/g, (match, inner) => {
    const newInner = inner
      .replace(/rgba\((\d+),(\d+),(\d+),0?\.(\d+)\)/g, (m, r, g, b, dec) => {
        const opacity = parseInt(dec, 10);
        const newOp = Math.round(opacity * 0.25);
        modified = true;
        totalReplaced++;
        return `rgba(${r},${g},${b},0.${String(newOp).padStart(2, '0')})`;
      })
      .replace(/rgba\((\d+),(\d+),(\d+),1\)/g, (m, r, g, b) => {
        modified = true;
        totalReplaced++;
        return `rgba(${r},${g},${b},0.25)`;
      });
    return 'shadow-[' + newInner + ']';
  });

  if (modified) {
    fs.writeFileSync(fp, content);
    console.log('Updated:', f);
  }
}
console.log('Total rgba values reduced:', totalReplaced);
