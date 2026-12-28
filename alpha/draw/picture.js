// Turns one drawing into a PNG, 2400 px wide, with its own font so numbers look the same everywhere.
import { render, layout, STYLE } from './diagram-engine.js';
let font = null;
const loadFont = async () => {
  try { const b = new Uint8Array(await (await fetch(new URL('inter-700.woff2', import.meta.url))).arrayBuffer()); let s = ''; b.forEach(c => { s += String.fromCharCode(c); }); return `<style>@font-face{font-family:Inter;font-weight:400 900;src:url(data:font/woff2;base64,${btoa(s)})}</style>`; } catch { return ''; }
};
export async function toPng(d) {
  font ||= await loadFont();
  const l = layout(d.view), W = 2400, H = Math.round(W * l.h / l.w), img = new Image();
  img.src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(render(d, STYLE, 'pic').replace('<svg ', `<svg width="${W}" height="${H}" `).replace(/(<svg[^>]*>)/, '$1' + font)); await img.decode();
  const c = Object.assign(document.createElement('canvas'), { width: W, height: H }), x = c.getContext('2d');
  const once = () => { x.fillStyle = '#fff'; x.fillRect(0, 0, W, H); x.drawImage(img, 0, 0, W, H); };
  once(); await new Promise(r => setTimeout(r, 120)); once();             // Safari can draw the first one before the font is ready
  const blob = await new Promise(r => c.toBlob(r, 'image/png'));
  if (!blob) throw new Error('No picture');
  return blob;
}
