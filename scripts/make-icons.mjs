// Renders build/icon.svg to the PNGs the app and the page use.
// The installers' .ico and .icns are made from build/icon.png when packaging.
import sharp from 'sharp'

await sharp('build/icon.svg', { density: 300 }).resize(1024, 1024).png().toFile('build/icon.png')
await sharp('build/icon.svg', { density: 300 }).resize(256, 256).png().toFile('public/favicon.png')
console.log('Wrote build/icon.png and public/favicon.png')
