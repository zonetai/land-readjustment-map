const fs=require('fs');
const o=JSON.parse(fs.readFileSync('out.json','utf8'));
const LP=JSON.parse(fs.readFileSync('landpool.json','utf8'));
const fix=k=>k.replace('|台','|臺');
{ const n={}; for(const k in o.DS) n[fix(k)]=o.DS[k]; o.DS=n; for(const L in o.PJ) for(const p of o.PJ[L]) p.d=p.d.replace(/^台/,'臺'); }
for(const k in LP){ const kk=fix(k); if(kk.endsWith('|*')){ if(o.CT[kk[0]]) o.CT[kk[0]].lp=LP[k]; } else if(o.DS[kk]) o.DS[kk].lp=LP[k]; }
for(const k in o.DS){ const y=o.DS[k].y; for(const yy in y) for(const c of ['lr','lc','li','la','ln']) delete y[yy][c]; }
for(const k in o.CT){ const y=o.CT[k].y; for(const yy in y) for(const c of ['lr','lc']) delete y[yy][c]; }
globalThis.GIS_DATA={}; globalThis.window=globalThis;
eval(fs.readFileSync('/home/user/land-readjustment-map/platform/packs/economy/data/towns.js','utf8'));
eval(fs.readFileSync('/home/user/land-readjustment-map/platform/packs/economy/data/county_stats.js','utf8'));
const tw=GIS_DATA.eco_towns, cs=GIS_DATA.eco_county_stats;
console.log(Object.keys(tw.features[0].properties).join(','), tw.features[0].geometry.type);
const cty=o.meta.cty; const inv={}; for(const k in cty) inv[cty[k]]=k;
const names=new Set(tw.features.map(f=>inv[f.properties.county]+'|'+f.properties.town));
console.log('missing', Object.keys(o.DS).filter(k=>!names.has(k)));
// simplified towns
const rd=c=>typeof c[0]==='number'?[Math.round(c[0]*1e4)/1e4,Math.round(c[1]*1e4)/1e4]:c.map(rd);
const feats=tw.features.map(f=>{ let sx=0,sy=0,n=0; const walk=c=>{ if(typeof c[0]==='number'){sx+=c[0];sy+=c[1];n++;} else c.forEach(walk); }; 
  // centroid of largest ring bbox
  let best=null,ba=0; const polys=f.geometry.type==='Polygon'?[f.geometry.coordinates]:f.geometry.coordinates; for(const p of polys){ const r=p[0]; let a=0; for(let i=0;i<r.length-1;i++) a+=r[i][0]*r[i+1][1]-r[i+1][0]*r[i][1]; a=Math.abs(a); if(a>ba){ba=a;best=r;} }
  walk(best); return {type:'Feature',properties:{k:inv[f.properties.county]+'|'+f.properties.town,c:[Math.round(sy/n*1e4)/1e4,Math.round(sx/n*1e4)/1e4]},geometry:{type:f.geometry.type,coordinates:rd(f.geometry.coordinates)}}; });
fs.mkdirSync('site/data',{recursive:true});
fs.writeFileSync('site/data/towns.js','window.PW_TOWNS='+JSON.stringify({type:'FeatureCollection',features:feats})+';');
const CS={}; for(const f of cs.features){ const p=f.properties; CS[inv[p.county]]={pir:p.pir,lbr:p.lbr,hh:p.hh,pop:p.pop}; }
console.log(JSON.stringify(CS.f));
// latest metrics per district
const QL=o.meta.QL; // drop last partial? compute windows: last 4 quarters ending at 115Q3 (index 22), prev 4
const iEnd=QL.indexOf('115Q3');
function win(s,end){ if(!s) return null; let sum=0,n=0; for(let i=end-3;i<=end;i++){ if(s.m[i]!=null){ sum+=s.m[i]*s.n[i]; n+=s.n[i]; } } return n>=10?[Math.round(sum/n*10)/10,n]:null; }
function latest(d){ const L={}; for(const c of ['pre','bn','bo','ap']){ const a=win(d[c],iEnd), b=win(d[c],iEnd-4); if(a){ L[c]=a[0]; L[c+'n']=a[1]; if(b) L[c+'g']=Math.round((a[0]/b[0]-1)*1000)/10; } }
  if(L.pre&&L.bo) L.pb=Math.round((L.pre/L.bo-1)*1000)/10; if(L.pre&&L.bn) L.pn=Math.round((L.pre/L.bn-1)*1000)/10;
  const y=d.y||{}; const pick=k=>{ for(const yy of ['115','114']){ if(y[yy]&&y[yy][k]!=null) return [y[yy][k],yy]; } return null; };
  for(const k of ['rn','ro','rs','pr','pk','pkn','tp','ar','tt','tn']){ const v=pick(k); if(v){ L[k]=Array.isArray(v[0])?v[0][0]:v[0]; L[k+'y']=v[1]; } }
  if(L.rn&&L.bn) L.yn=Math.round(L.rn*12/(L.bn*1e4)*1000)/10; if(L.ro&&L.bo) L.yo=Math.round(L.ro*12/(L.bo*1e4)*1000)/10;
  if(L.rn&&L.pre) L.yp=Math.round(L.rn*12/(L.pre*1e4)*1000)/10;
  if(d.lp&&d.lp.lrb) L.lr=d.lp.lrb[0];
  return L; }
for(const k in o.DS) o.DS[k].L=latest(o.DS[k]);
for(const k in o.CT) o.CT[k].L=latest(o.CT[k]);
const meta={QL,cty,log:o.meta.log,pre:o.meta.pre,built:o.meta.built,latestQ:'115Q3',win:'114Q4～115Q3',nproj:Object.values(o.PJ).reduce((s,a)=>s+a.length,0)};
fs.writeFileSync('site/data/core.js','window.PW_CORE='+JSON.stringify({meta,DS:o.DS,CT:o.CT,CS})+';');
for(const L in o.PJ) fs.writeFileSync('site/data/proj-'+L+'.js','(window.PW_PROJ=window.PW_PROJ||{})["'+L+'"]='+JSON.stringify(o.PJ[L])+';');
// search index: name, L, district, unit
const idx=[]; for(const L in o.PJ) for(const p of o.PJ[L]) idx.push([p.n,L,p.d,p.u||null,p.c]);
fs.writeFileSync('site/data/index.js','window.PW_INDEX='+JSON.stringify(idx)+';');
console.log(JSON.stringify(o.DS['f|林口區'].L), JSON.stringify(o.CT['*'].L), JSON.stringify(o.CT.a.L));
// rankings for doc
const arr=Object.entries(o.DS).filter(([k,d])=>d.L.pre&&d.L.pren>=100).map(([k,d])=>[cty[k[0]]+k.slice(2),d.L]);
console.log('n dist w presale',arr.length);
console.log('top premium vs old', arr.filter(x=>x[1].pb!=null&&x[1].bon>=50).sort((a,b)=>b[1].pb-a[1].pb).slice(0,6).map(x=>x[0]+' '+x[1].pre+'/'+x[1].bo+' '+x[1].pb+'%').join('; '));
console.log('low premium', arr.filter(x=>x[1].pb!=null&&x[1].bon>=50).sort((a,b)=>a[1].pb-b[1].pb).slice(0,6).map(x=>x[0]+' '+x[1].pre+'/'+x[1].bo+' '+x[1].pb+'%').join('; '));
console.log('yoy top', arr.filter(x=>x[1].preg!=null).sort((a,b)=>b[1].preg-a[1].preg).slice(0,5).map(x=>x[0]+' '+x[1].preg).join('; '), '| bottom', arr.filter(x=>x[1].preg!=null).sort((a,b)=>a[1].preg-b[1].preg).slice(0,5).map(x=>x[0]+' '+x[1].preg).join('; '));
