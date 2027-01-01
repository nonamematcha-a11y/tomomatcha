/* ============================================================================
 * Dibuja las imágenes de la tarjeta de sellos (public/wallet/<diseño>/; las de
 * otra meta que no sea 8, en /<diseño>/<meta>/, ver GOALS en lib/card-design.ts).
 *
 * Se generan una vez y se suben al repo: usan filtros que el servidor no sabe
 * dibujar. Necesita Playwright instalado aparte; no es dependencia del sistema.
 * Google guarda cada imagen para siempre: si cambias un dibujo ya publicado,
 * cambia también el nombre del archivo (aquí y en lib/card-design.ts).
 *
 *   node scripts/arte-tarjeta.mjs [metas]   (p. ej. 6 10; sin nada, las tres)
 * ========================================================================== */
import fs from "node:fs";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";
import sharp from "sharp";

const { chromium } = createRequire(import.meta.url)("playwright");
const P = fileURLToPath(new URL("../public/", import.meta.url));
const hex=h=>({r:parseInt(h.slice(1,3),16),g:parseInt(h.slice(3,5),16),b:parseInt(h.slice(5,7),16)});
async function tint(color,box){const a=await sharp(P+'brand/tm-logo.png').extract(box).resize({width:600}).extractChannel(3).png().toBuffer({resolveWithObject:true});
 const b=await sharp({create:{width:a.info.width,height:a.info.height,channels:3,background:hex(color)}}).joinChannel(a.data).png().toBuffer();return 'data:image/png;base64,'+b.toString('base64')}
const FULL={left:140,top:0,width:530,height:316};
const BAS='M19 19H95V71H162V19H238V71H305V19H381V181L200 381 19 181ZM114 142 200 258 286 142Z';
let uid=0;
const rng=s=>()=>(s=(s*16807)%2147483647)/2147483647;
const defs=u=>`<filter id="wood${u}" x="0" y="0" width="100%" height="100%"><feTurbulence type="fractalNoise" baseFrequency=".0035 .09" numOctaves="4" seed="4"/><feColorMatrix values="0 0 0 0 .1  0 0 0 0 .045  0 0 0 0 .02  1.5 0 0 0 -.45"/></filter>
<filter id="grain${u}" x="0" y="0" width="100%" height="100%"><feTurbulence type="fractalNoise" baseFrequency=".75" numOctaves="2" seed="8"/><feColorMatrix values="0 0 0 0 .5  0 0 0 0 .5  0 0 0 0 .5  0 0 0 .9 -.35"/></filter>
<filter id="liq${u}" x="-20%" y="-20%" width="140%" height="140%"><feTurbulence type="fractalNoise" baseFrequency=".0045 .008" numOctaves="2" seed="5" result="n"/><feDisplacementMap in="SourceGraphic" in2="n" scale="130" xChannelSelector="R" yChannelSelector="G"/></filter>
<filter id="soft${u}" x="-30%" y="-30%" width="160%" height="160%"><feGaussianBlur stdDeviation="9"/></filter>
<filter id="sh${u}" x="-40%" y="-40%" width="190%" height="190%"><feDropShadow dx="7" dy="10" stdDeviation="8" flood-color="#000" flood-opacity=".5"/></filter>
<filter id="sh2${u}" x="-40%" y="-40%" width="190%" height="190%"><feDropShadow dx="0" dy="4" stdDeviation="4" flood-color="#1c2a08" flood-opacity=".4"/></filter>
<radialGradient id="mat${u}" cx=".42" cy=".38"><stop offset="0" stop-color="#8cc52f"/><stop offset=".6" stop-color="#5f9c1c"/><stop offset=".9" stop-color="#3f7413"/><stop offset="1" stop-color="#a5cf57"/></radialGradient>
<linearGradient id="liqg${u}" x2="0" y2="1"><stop offset="0" stop-color="#7db526"/><stop offset=".5" stop-color="#5f9c1c"/><stop offset="1" stop-color="#427a14"/></linearGradient>
<linearGradient id="lit${u}" x2="0" y2="1"><stop offset="0" stop-color="#dff08a"/><stop offset=".22" stop-color="#9ccb3c"/><stop offset="1" stop-color="#4d8a1c"/></linearGradient>
<linearGradient id="unl${u}" x2="0" y2="1"><stop offset="0" stop-color="#4c7a54"/><stop offset=".3" stop-color="#2b5138"/><stop offset="1" stop-color="#173425"/></linearGradient>
<linearGradient id="red${u}" x2="0" y2="1"><stop offset="0" stop-color="#f58a55"/><stop offset=".25" stop-color="#d9482a"/><stop offset="1" stop-color="#a8301c"/></linearGradient>
<linearGradient id="led${u}" x2="0" y2="1"><stop offset="0" stop-color="#ffe9a0" stop-opacity=".95"/><stop offset=".3" stop-color="#ffe08a" stop-opacity=".35"/><stop offset="1" stop-color="#ffe08a" stop-opacity="0"/></linearGradient>
<linearGradient id="gl${u}" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#fff" stop-opacity=".95"/><stop offset=".4" stop-color="#fff" stop-opacity=".25"/><stop offset=".7" stop-color="#fff" stop-opacity=".15"/><stop offset="1" stop-color="#fff" stop-opacity=".7"/></linearGradient>`;
// vaso a mano, como sus ilustraciones a linea
const CUPL="M-15-14C-8-16 9-16 15-13 15-4 13 9 11 19 4 21-6 21-11 19-13 9-15-3-15-14ZM-14-3C-8-6-4 0 1-3 6-6 9-1 14-3M3-15C5-22 7-26 10-30L16-31";
const line=(c,x,y,r,w=2.6)=>`<path transform="translate(${x} ${y}) scale(${r/40})" d="${CUPL}" fill="none" stroke="${c}" stroke-width="${w}" stroke-linecap="round" stroke-linejoin="round"/>`;
const grain=(u,W,H,o)=>`<rect width="${W}" height="${H}" filter="url(#grain${u})" opacity="${o}" style="mix-blend-mode:overlay"/>`;
const wood=(u,W,H)=>`<rect width="${W}" height="${H}" fill="#3b2117"/><rect width="${W}" height="${H}" filter="url(#wood${u})"/>`;
// vaso visto desde arriba sobre portavasos de madera
function glass(u,x,y,r,full,rot,seed){const q=rng(seed*977+13);for(let i=0;i<9;i++)q();let g=`<g filter="url(#sh${u})"><circle r="46" fill="#6b3a22"/></g><circle r="46" fill="none" stroke="#8f5636" stroke-width="2"/>`;
 if(full){g+=`<circle r="38" fill="url(#mat${u})"/>`;for(let i=0;i<34;i++){const a=q()*6.28,d=29+q()*7;g+=`<circle cx="${d*Math.cos(a)}" cy="${d*Math.sin(a)}" r="${.6+q()*1.9}" fill="#d3ea9a" opacity="${.25+q()*.5}"/>`}
  g+=`<g transform="rotate(${rot}) translate(4 3) scale(1.12)"><rect x="-15" y="-15" width="29" height="29" rx="6" fill="#2f5c10" opacity=".55"/><rect x="-15" y="-15" width="29" height="29" rx="6" fill="none" stroke="#d9efb0" stroke-opacity=".75" stroke-width="1.6"/><path d="M-10-10 8-9 2 1-9 5Z" fill="#e8f7c8" opacity=".38"/></g>`}
 else g+=`<circle r="38" fill="#24130c" opacity=".55"/><circle r="27" fill="none" stroke="#fff" stroke-opacity=".22" stroke-width="1.5"/>`;
 g+=`<circle r="39" fill="none" stroke="url(#gl${u})" stroke-width="${full?3.2:3}"/><path d="M-31-20A37 37 0 0 1-12-35" stroke="#fff" stroke-opacity="${full?.85:.55}" stroke-width="3" stroke-linecap="round" fill="none"/>`;
 return `<g transform="translate(${x} ${y}) scale(${r/46})">${g}</g>`}

const INK='#1d1a14';
// cada dibujo: [mancha de color, linea a mano]
const ICON=[
 ['<path d="M-21-5C-9 0 11 0 21-5 20 9 11 17 7 18H-8C-12 17-20 8-21-5Z" fill="#dd8a5c"/><ellipse cy="-7" rx="20" ry="5" fill="#6aa81f"/>','M-22-7C-20-13 20-14 22-7 20-1-20 0-22-7ZM-22-7C-22 8-12 17-8 19 0 20 4 20 8 18 13 16 22 7 22-7M-9 19-10 23C-4 24 5 24 10 23L8 18'],
 ['<path d="M-6-4C-10 4-14 12-13 21H13C14 12 10 4 6-4Z" fill="#e8c46a"/>','M-5-25C-2-26 3-26 5-25L6-5C2-4-3-4-6-5ZM-6-5C-10 4-14 12-13 21M6-5C10 4 14 12 13 21M-3-4C-5 6-7 14-7 22M0-4V23M3-4C5 6 7 14 7 22M-13 21C-6 25 6 25 13 21M-6-10H6'],
 ['<circle r="20" fill="#3a332a"/><circle r="8" fill="#dd4a2c"/>','M0-22C13-22 22-12 22 0 22 13 12 22 0 22-13 22-22 12-22 0-22-12-12-22 0-22ZM-15-4C-14-10-9-15-3-15M15 4C14 10 9 15 3 15M0-8C5-8 8-4 8 0 8 5 4 8 0 8-5 8-8 4-8 0-8-5-4-8 0-8ZM-1-1 1 1'],
 ['<path d="M-19 1C-16-16 4-22 16-13 25-4 20 14 6 19-8 23-20 14-19 1Z" fill="#7cae33"/>','M-21 1C-18-18 4-24 17-14 27-4 21 15 6 20-9 25-22 15-21 1ZM-9-8-3-11 0-5-7-3ZM7-2 13-5 15 2 9 4ZM-6 8 0 6 2 12-5 13ZM-14 2-13 3M4-13 5-12M12 11 13 10'],
 ['<path d="M-20 5H18V17H-20Z" fill="#dd4a2c"/><path d="M-17-8H20V4H-17Z" fill="#ffc93c"/><path d="M-20-20H14V-9H-20Z" fill="#6aa81f"/>','M-20 5C-6 4 8 6 19 4L18 17C6 18-8 17-20 18-23 14-23 9-20 5ZM-16-8C-4-9 8-7 21-9L20 4M-16-8C-19-4-19 1-17 4M-20-20C-8-21 4-19 15-21L14-9C4-8-8-10-19-9-22-12-22-17-20-20ZM-14 11H10M-10-2H12M-13-15H6'],
 ['<path d="M-15-8H14L10 20H-11Z" fill="#f6f1e6"/><path d="M-15-9C-8-12 7-12 14-9L12 5C6 1-2 9-13 4Z" fill="#6aa81f"/>','M-16-13C-8-16 9-16 16-13 15-3 13 10 11 20 4 22-6 22-11 20-13 9-15-3-16-13ZM-14 3C-8 9-3 1 3 4 7 6 10 3 13 2M-8-9-1-11 1-4-6-2ZM4-15C6-22 8-26 11-30L17-31'],
 ['<path d="M-17 17C-21-6-4-20 18-20 20 2 6 17-17 17Z" fill="#6aa81f"/>','M-19 20C-12 8-2-2 10-11M-16 15C-22-7-3-21 19-21 21 2 6 18-12 14M-6 4-8-7M1-3 0-13M-1 0 9 3']];
const draw=(i,x,y,r,off=1)=>`<g transform="translate(${x} ${y}) scale(${r/40})"><g transform="translate(${1.8*off} ${1.8*off})">${ICON[i][0]}</g><path d="${ICON[i][1]}" fill="none" stroke="${INK}" stroke-width="2.3" stroke-linecap="round" stroke-linejoin="round"/></g>`;
const disc=(u,x,y,r,f)=>`<g filter="url(#sh2${u})"><circle cx="${x}" cy="${y}" r="${r}" fill="${f}"/></g>`;
const empty=(x,y,r)=>`<circle cx="${x}" cy="${y}" r="${r}" fill="#fffdf8" fill-opacity=".75" stroke="#8a7f6c" stroke-width="2.6" stroke-dasharray="9 7"/>`;
const prize=(u,x,y,r)=>disc(u,x,y,r,'#ffc93c')+`<g>${line(INK,x,y+r*.1,r*.95,2.9)}</g>`;
const mark=(u,i,x,y,r,on)=>on?disc(u,x,y,r,'#fffaf0')+draw(i,x,y,r*1.02):empty(x,y,r);
const artB=(d,n,W,H,u,G)=>{const win=n==G,tall=H>W*.45,x0=W*.04,seg=W*.92/G,lx=win?W*1.3:x0+seg*n+seg*.05,y=H*.5;let m=`<rect width="${W}" height="${H}" fill="#f6f1e6"/><g filter="url(#liq${u})"><path d="M-200-200H${lx+70}V${H+200}H-200Z" fill="#a9cc6a" opacity=".55"/><path d="M-200-200H${lx+26}V${H+200}H-200Z" fill="url(#liqg${u})"/>`;
  const e=win?W*1.3:lx*.85;m+=`<path d="M-200 ${H*.16}H${e}M-200 ${H*.9}H${e}" stroke="#b5d873" stroke-width="9" opacity=".55"/><path d="M-200 ${H*.06}H${e}M-200 ${H*.97}H${e}" stroke="#35660f" stroke-width="12" opacity=".4"/></g>`+grain(u,W,H,.3);
  if(win){const r=W*.0483;[-3,-2,-1,1,2,3].forEach((i,k)=>m+=mark(u,k,W*.5+i*W*.1+Math.sign(i)*W*.088,y+[26,-22,18][Math.abs(i)-1],r,1));return m+prize(u,W*.5,y,H*.4)}
  const r=Math.min(seg*.47,H*.19);for(let i=0;i<G;i++){const x=x0+seg*(i+.5);m+=i==G-1?prize(u,x,y,r):mark(u,i%7,x,y,r,i<n)}return m};
const art={
 A(d,n,W,H,u,G){const win=n==G,tall=H>W*.45;let m=wood(u,W,H);
  if(win){m+=glass(u,W*.5,H*.5,H*.4,1,18,3);[[.3,.33,.2],[.7,.33,.2],[.2,.74,.2],[.8,.74,.2],[.1,.3,.2],[.9,.3,.2],[.33,.84,.13]].slice(0,6).forEach((p,i)=>m+=glass(u,W*p[0],H*p[1],H*p[2],1,i*37,i+5));return m+grain(u,W,H,.5)}
  const k=G/2,cx=G>8?W*.445:W*.47,dx=Math.min(W*.215,W*.825/k),r=Math.min(W*.088,H*.215,dx*.45);for(let i=0;i<G;i++){const x=cx+((i%k)-(k-1)/2)*dx,y=H*(i<k?.265:.735);m+=i==G-1?glass(u,x,y,r,0,0,1)+`<circle cx="${x}" cy="${y}" r="${r*.8}" fill="#ffc93c"/>`+line('#3b2117',x,y+r*.07,r*.92,3):glass(u,x,y,r,i<n,([12,48,-20][i]??0),i+2)}
  return m+grain(u,W,H,.5)},
 B:artB,
 C(d,n,W,H,u,G){const win=n==G,top=H*.17,g=7,tw=W/G,th=H-top;let m=`<rect width="${W}" height="${H}" fill="#0c1a12"/>`;const q=rng(77);
  for(let i=0;i<G;i++){const on=i<n,x=i*tw+g/2,y=top+g,w=tw-g,hh=th*.8-g;const f=i==G-1?'red':on?'lit':'unl';
   m+=`<rect x="${x}" y="${y}" width="${w}" height="${hh}" rx="5" fill="url(#${f}${u})" opacity="${i==G-1&&!on?.92:1}"/><path d="M${x+10} ${y+12}C${x+w*.3} ${y+5} ${x+w*.7} ${y+5} ${x+w-10} ${y+12}V${y+22}C${x+w*.7} ${y+16} ${x+w*.3} ${y+16} ${x+10} ${y+24}Z" fill="#fff" opacity="${on?.5:.2}"/><path d="M${x+w*.14} ${y+hh*.3}Q${x+w*.08} ${y+hh*.6} ${x+w*.16} ${y+hh*.9}" stroke="#fff" stroke-opacity="${.12+q()*.14}" stroke-width="5" fill="none" stroke-linecap="round"/>`;
   m+=`<rect x="${x}" y="${y+hh+g}" width="${w}" height="${th}" rx="5" fill="${on&&win?'#5b9422':['#234a33','#1d3f2b','#28523a'][i%3]}"/>`;
   const cx=x+w/2,cy=y+hh*.56;
   if(i==G-1)m+=`<ellipse cx="${cx}" cy="${cy}" rx="${w*.37}" ry="${w*.58}" fill="none" stroke="#ffe9c9" stroke-width="3.4"/>`+line('#ffe9c9',cx,cy+4,w*.52,3.2);
   else m+=`<g opacity="${on?1:.38}">${line(on?'#16270a':'#a8c7ab',cx,cy+4,w*.56,on?3.4:2.6)}</g>`}
  m+=`<rect y="${top}" width="${W}" height="${H*.5}" fill="url(#led${u})" opacity="${win?1:.75}" style="mix-blend-mode:screen"/>`;
  m+=`<svg width="${W}" height="${top}" viewBox="0 0 ${W} ${top}">${wood(u,W,top)}</svg><rect y="${top-5}" width="${W}" height="5" fill="#fff0b8"/>`;
  return m+grain(u,W,H,.35)}};
const D=[
 {id:'A',dir:'barra',fg:'#ffc93c',logo:'#ffc93c',winfg:'#2d1810',winlogo:'#2d1810'},
 {id:'B',dir:'vertido',fg:'#231c16',logo:'#231c16',winfg:'#fff6e0',winlogo:'#fff6e0'},
 {id:'C',dir:'azulejo',fg:'#f3ecd8',logo:'#f3ecd8',winfg:'#fff0d6',winlogo:'#fff0d6'}];
const svg=(d,n,W,H,G=8)=>{const u=++uid;return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${H}" width="100%" style="display:block"><defs>${defs(u)}</defs>${art[d.id](d,n,W,H,u,G)}</svg>`};

/* Apple no deja poner nada abajo del QR: en iPhone el crédito va en la franja. */
export const credit = (d, n, goal = 8) => {
  const color = d.id == "B" ? (n == goal ? "#fff6e0" : INK) : "#f3dcb4";
  const logo = d.id == "B" && n / goal >= 0.75 ? color : "#e8591c";
  const shield = (h) => `<svg viewBox="0 0 400 400" style="width:${h}px;height:${h}px;flex:none"><path d="${BAS}" fill="${logo}" fill-rule="evenodd"/></svg>`;
  const box = (css, html) => `<div style="position:absolute;display:flex;align-items:center;font:600 27px/1.15 Inter;color:${color};${css}">${html}</div>`;
  if (d.id == "A") return box("right:12px;bottom:20px;width:130px;flex-direction:column;gap:6px;text-align:center;font-size:24px", `${shield(40)}<span>Hecho por<br>Bastión</span>`);
  return box(`right:30px;gap:10px;${d.id == "C" ? "top:16px" : "bottom:22px"}`, `Hecho por ${shield(36)} Bastión`);
};
/** En Android y en la página sí va abajo del QR. */
export const creditLine = (color) =>
  `<div style="display:inline-flex;align-items:center;gap:14px;height:80px;padding:0 4px;font:600 46px/1 Inter;color:${color};white-space:nowrap">Hecho por <svg viewBox="0 0 400 400" style="width:60px;height:60px"><path d="${BAS}" fill="#e8591c" fill-rule="evenodd"/></svg> Bastión</div>`;
export { D, svg, tint, FULL };

async function main() {
  const goals = process.argv.length > 2 ? process.argv.slice(2).map(Number) : [6, 8, 10];
  const browser = await chromium.launch();
  const save = (buf, file, width) =>
    sharp(buf).resize(width ? { width } : undefined).png({ palette: true, quality: 82, dither: 0.6, effort: 9 }).toFile(file);
  await Promise.all(D.map(async (d) => {
    const page = await browser.newPage({ viewport: { width: 1125, height: 600 } });
    const draw = async (html, omitBackground = false) => {
      await page.setContent(`<meta charset="utf-8"><style>body{margin:0;background:transparent}</style>${html}`);
      return page.locator("body > div").screenshot({ omitBackground });
    };
    const dir = `${P}wallet/${d.dir}/`;
    fs.mkdirSync(dir, { recursive: true });
    for (const goal of goals) for (let n = 0; n <= goal; n++) {
      const out = goal === 8 ? dir : `${dir}${goal}/`;
      fs.mkdirSync(out, { recursive: true });
      const strip = (W, H, extra) => `<div style="position:relative;width:${W}px;height:${H}px;overflow:hidden">${svg(d, n, W, H, goal)}${extra}</div>`;
      const apple = await draw(strip(1125, 432, credit(d, n, goal)));
      await save(apple, `${out}${n}.png`);
      await save(apple, `${out}${n}@2x.png`, 750);
      await save(await draw(strip(1032, 500, "")), `${out}google-${n}.png`);
    }
    if (goals.includes(8)) for (const [file, color] of [["logo", d.logo], ["logo-premio", d.winlogo]]) {
      const raw = Buffer.from((await tint(color, FULL)).split(",")[1], "base64");
      await sharp(raw).resize({ height: 150 }).png().toFile(`${dir}${file}.png`);
      await sharp(raw).resize({ height: 100 }).png().toFile(`${dir}${file}@2x.png`);
      if (file === "logo") {
        const wide = await sharp(raw).resize({ height: 400 }).png().toBuffer({ resolveWithObject: true });
        await sharp(wide.data).extend({ right: 1280 - wide.info.width, background: { r: 0, g: 0, b: 0, alpha: 0 } }).png().toFile(`${dir}google-logo.png`);
      }
    }
    if (goals.includes(8)) await sharp(await draw(creditLine(d.fg), true)).png().toFile(`${dir}bastion.png`);
  }));
  await browser.close();
}
if (process.argv[1] === fileURLToPath(import.meta.url)) await main();
