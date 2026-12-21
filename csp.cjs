// The page's Content-Security-Policy, shared by the desktop app (sent as a
// header) and the browser build (written into index.html).
//
// The page may only load its own files, run its own scripts and WebAssembly
// (the sound engine), and talk to one outside host: raw.githubusercontent.com,
// where the game lists and box art come from. If a downloaded list or picture
// ever carried something hostile, it would have nowhere to run and nowhere to
// send anything.
module.exports = [
  "default-src 'self'",
  "script-src 'self' 'wasm-unsafe-eval'",
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' blob: data:",
  "connect-src 'self' https://raw.githubusercontent.com",
  "worker-src 'self' blob:",
  "object-src 'none'",
  "base-uri 'none'",
  "form-action 'none'",
].join('; ')
