/**
 * HTML ファイルと appsscript.json を dist/ にコピーするスクリプト
 * tsc は .ts → .js のみ処理するため、非TSファイルは手動でコピーが必要
 */
const fs = require('fs');
const path = require('path');

const srcDir = path.join(__dirname, '..', 'src');
const distDir = path.join(__dirname, '..', 'dist');

// dist ディレクトリがなければ作成
if (!fs.existsSync(distDir)) {
  fs.mkdirSync(distDir, { recursive: true });
}

// コピー対象: .html, appsscript.json
function copyAssets(dir, relPath) {
  const entries = fs.readdirSync(dir, { withFileTypes: true });
  for (const entry of entries) {
    const srcPath = path.join(dir, entry.name);
    const rel = path.join(relPath, entry.name);
    if (entry.isDirectory()) {
      copyAssets(srcPath, rel);
    } else if (entry.name.endsWith('.html') || entry.name === 'appsscript.json') {
      const destPath = path.join(distDir, rel);
      const destDir = path.dirname(destPath);
      if (!fs.existsSync(destDir)) {
        fs.mkdirSync(destDir, { recursive: true });
      }
      fs.copyFileSync(srcPath, destPath);
      console.log(`Copied: ${rel}`);
    }
  }
}

copyAssets(srcDir, '');
console.log('Asset copy complete.');
