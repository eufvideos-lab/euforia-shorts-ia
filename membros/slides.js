// uso: node slides.js <n>  -> gera PNGs em s<n>/ (0=abertura, 1..k=parágrafos, k+1=fecho)
const {chromium}=require('playwright');const fs=require('fs');
const A=JSON.parse(fs.readFileSync('aulas.json','utf8')); // aulas.json = MODULOS da página em lista (n, t, leva, txt, mod)
const html=fs.readFileSync(require('path').join(__dirname,'..','paginas','membros.html'),'utf8');
const logo=html.match(/<div class="logo"><img alt="Grupo Euforia" src="([^"]+)"/)[1];
const esc=s=>s.replace(/[&<>]/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;'}[c]));
const css=`*{box-sizing:border-box;margin:0;padding:0}body{width:1920px;height:1080px;background:#050505;color:#F2EFEA;font-family:Inter,sans-serif;overflow:hidden;position:relative}
.top{position:absolute;left:110px;right:110px;top:70px;display:flex;justify-content:space-between;align-items:center}.top img{height:54px}
.tag{font:800 26px Archivo;letter-spacing:.14em;text-transform:uppercase;color:#FF6518}
.bar{position:absolute;left:110px;right:110px;bottom:80px;display:flex;gap:10px}.bar i{flex:1;height:8px;background:#24211f}.bar i.on{background:#FF6518}
.mid{position:absolute;left:110px;right:110px;top:190px;bottom:150px;display:flex;flex-direction:column;justify-content:center}
.p{font:600 var(--fs) /1.28 Archivo;max-width:1560px;text-wrap:pretty}.p b{color:#FF6518;font-weight:800}
.num{font:900 300px/0.85 Archivo;color:#FF6518;letter-spacing:-.04em}.tit{font:900 104px/1.02 Archivo;letter-spacing:-.02em;margin-top:34px;max-width:1500px;text-wrap:balance}
.mod{font:500 36px Inter;color:#9a948d;margin-top:30px}
.fim{background:#FF6518;color:#050505}.fim .tag{color:#050505}.fim .p{font-weight:800}.fim .k{font:800 30px Archivo;letter-spacing:.14em;text-transform:uppercase;margin-bottom:34px}
.fim .top img{filter:brightness(0)}`;
const page=(cls,inner)=>`<!doctype html><html><head><meta charset="utf-8"><link href="https://fonts.googleapis.com/css2?family=Archivo:wght@500;600;800;900&family=Inter:wght@400;500;600&display=swap" rel="stylesheet"><style>${css}</style></head><body class="${cls}">${inner}</body></html>`;
(async()=>{const n=Number(process.argv[2]);const a=A[n-1];const d='s'+n;fs.mkdirSync(d,{recursive:true});
const nn=String(n).padStart(2,'0');const top=`<div class="top"><img src="${logo}"><span class="tag">Aula ${nn} · ${esc(a.mod)}</span></div>`;
const b=await chromium.launch();const p=await b.newPage({viewport:{width:1920,height:1080},deviceScaleFactor:1});
const shot=async(i,h)=>{await p.setContent(h,{waitUntil:'networkidle'});await p.evaluate(()=>document.fonts.ready);await p.screenshot({path:`${d}/${String(i).padStart(2,'0')}.png`})};
await shot(0,page('',`<div class="top"><img src="${logo}"><span class="tag">Área de membros</span></div><div class="mid"><div class="num">${nn}</div><div class="tit">${esc(a.t)}</div><div class="mod">${esc(a.mod)}</div></div>`));
for(let i=0;i<a.txt.length;i++){const t=a.txt[i];const m=t.match(/^(.+?[.?:!])(\s.+)$/);const h=m?`<b>${esc(m[1])}</b>${esc(m[2])}`:esc(t);
 const fs_=t.length>300?50:t.length>220?58:t.length>140?66:76;
 const bar='<div class="bar">'+a.txt.map((_,k)=>`<i class="${k<=i?'on':''}"></i>`).join('')+'</div>';
 await shot(i+1,page('',top+`<div class="mid"><p class="p" style="--fs:${fs_}px">${h}</p></div>`+bar));}
await shot(a.txt.length+1,page('fim',top+`<div class="mid"><div class="k">O principal desta aula</div><p class="p" style="--fs:88px">${esc(a.leva)}</p></div>`));
await b.close();console.log('ok',n,a.txt.length+2)})();
