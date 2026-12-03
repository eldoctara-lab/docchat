// Doc chat local tools. Everything runs in the browser, free, no keys.
(function(){
const CDN={
  pdflib:'https://cdn.jsdelivr.net/npm/pdf-lib@1.17.1/dist/pdf-lib.min.js',
  xlsx:'https://cdn.jsdelivr.net/npm/xlsx@0.18.5/dist/xlsx.full.min.js',
  qr:'https://cdn.jsdelivr.net/npm/qrcode-generator@1.4.4/qrcode.js',
  jsqr:'https://cdn.jsdelivr.net/npm/jsqr@1.4.0/dist/jsQR.js',
  jszip:'https://cdn.jsdelivr.net/npm/jszip@3.10.1/dist/jszip.min.js',
  pdfjs:'https://cdn.jsdelivr.net/npm/pdfjs-dist@3.11.174/build/pdf.min.js',
  tess:'https://cdn.jsdelivr.net/npm/tesseract.js@5/dist/tesseract.min.js'
};
const loaded={};
function lib(k){
  if(loaded[k]) return loaded[k];
  return loaded[k]=new Promise((res,rej)=>{
    const s=document.createElement('script'); s.src=CDN[k]; s.onload=()=>res(); s.onerror=()=>{delete loaded[k];rej(new Error('مقدرتش أحمل أداة '+k+'. اتأكد من النت.'))}; document.head.append(s);
  });
}
const DC={};
const sleep=ms=>new Promise(r=>setTimeout(r,ms));
const readBuf=f=>new Promise((res,rej)=>{const r=new FileReader();r.onload=()=>res(r.result);r.onerror=rej;r.readAsArrayBuffer(f)});
const readUrl=f=>new Promise((res,rej)=>{const r=new FileReader();r.onload=()=>res(r.result);r.onerror=rej;r.readAsDataURL(f)});
function loadImg(src,cors){return new Promise((res,rej)=>{const i=new Image(); if(cors)i.crossOrigin='anonymous'; i.onload=()=>res(i); i.onerror=()=>rej(new Error('img')); i.src=src})}
DC.fileToImg=async f=>loadImg(await readUrl(f));
DC.blobUrl=b=>URL.createObjectURL(b);

// ---------- images (Pollinations, free, no key) ----------
DC.imgUrl=(prompt,seed,w,h)=>'https://image.pollinations.ai/prompt/'+encodeURIComponent(prompt)+'?width='+(w||1024)+'&height='+(h||1024)+'&nologo=true&seed='+(seed||Math.floor(Math.random()*1e6));

// ---------- QR ----------
DC.qr=async text=>{
  await lib('qr');
  const q=qrcode(0,'M'); q.addData(text); q.make();
  const n=q.getModuleCount(), px=10, m=4, size=(n+m*2)*px;
  const c=document.createElement('canvas'); c.width=c.height=size; const x=c.getContext('2d');
  x.fillStyle='#fff'; x.fillRect(0,0,size,size); x.fillStyle='#000';
  for(let r=0;r<n;r++)for(let k=0;k<n;k++) if(q.isDark(r,k)) x.fillRect((k+m)*px,(r+m)*px,px,px);
  return new Promise(res=>c.toBlob(b=>res({blob:b,name:'qr.png'}),'image/png'));
};
DC.qrRead=async f=>{
  await lib('jsqr');
  const i=await DC.fileToImg(f), c=document.createElement('canvas'); c.width=i.width; c.height=i.height;
  const x=c.getContext('2d'); x.drawImage(i,0,0); const d=x.getImageData(0,0,c.width,c.height);
  const r=jsQR(d.data,c.width,c.height); return r?r.data:null;
};

// ---------- spreadsheets ----------
DC.sheet=async a=>{
  await lib('xlsx');
  const wb=XLSX.utils.book_new();
  (a.sheets||[]).forEach((s,i)=>{ const ws=XLSX.utils.aoa_to_sheet(s.rows||[]); XLSX.utils.book_append_sheet(wb,ws,String(s.name||('Sheet'+(i+1))).slice(0,31)) });
  if(!wb.SheetNames.length) XLSX.utils.book_append_sheet(wb,XLSX.utils.aoa_to_sheet([[]]),'Sheet1');
  const out=XLSX.write(wb,{bookType:'xlsx',type:'array'});
  const name=(String(a.filename||'sheet').replace(/[^\w\u0600-\u06FF.-]+/g,'_').replace(/\.xlsx$/i,''))+'.xlsx';
  return {blob:new Blob([out],{type:'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'}),name};
};
DC.sheetToText=async f=>{
  await lib('xlsx');
  const wb=XLSX.read(await readBuf(f),{type:'array'});
  return wb.SheetNames.map(n=>'### '+n+'\n'+XLSX.utils.sheet_to_csv(wb.Sheets[n])).join('\n\n');
};

// ---------- calendar / reminders ----------
function icsDate(d){return d.toISOString().replace(/[-:]/g,'').replace(/\.\d+/,'')}
DC.ics=a=>{
  const s=new Date(a.start); if(isNaN(s)) throw new Error('الوقت مش مفهوم: '+a.start);
  const e=a.end&&!isNaN(new Date(a.end))?new Date(a.end):new Date(s.getTime()+3600e3);
  const esc=t=>String(t||'').replace(/\\/g,'\\\\').replace(/\n/g,'\\n').replace(/[,;]/g,m=>'\\'+m);
  const mins=a.remind_minutes_before==null?10:a.remind_minutes_before;
  const txt=['BEGIN:VCALENDAR','VERSION:2.0','PRODID:-//DocChat//EN','BEGIN:VEVENT','UID:'+Date.now()+'@docchat','DTSTAMP:'+icsDate(new Date()),'DTSTART:'+icsDate(s),'DTEND:'+icsDate(e),'SUMMARY:'+esc(a.title),'DESCRIPTION:'+esc(a.details),
    'BEGIN:VALARM','ACTION:DISPLAY','DESCRIPTION:'+esc(a.title),'TRIGGER:-PT'+mins+'M','END:VALARM','END:VEVENT','END:VCALENDAR'].join('\r\n');
  const gcal='https://calendar.google.com/calendar/render?action=TEMPLATE&text='+encodeURIComponent(a.title)+'&dates='+icsDate(s)+'/'+icsDate(e)+'&details='+encodeURIComponent(a.details||'');
  return {blob:new Blob([txt],{type:'text/calendar'}),name:'event.ics',gcal,start:s};
};

// ---------- documents ----------
function esc(s){return String(s).replace(/[&<>]/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;'}[c]))}
function inl(s){return esc(s).replace(/`([^`]+)`/g,'<code>$1</code>').replace(/\*\*([^*]+)\*\*/g,'<b>$1</b>').replace(/\*([^*\n]+)\*/g,'<i>$1</i>').replace(/\[([^\]]+)\]\((https?:[^)\s]+)\)/g,'<a href="$2">$1</a>')}
DC.md=md=>{
  const L=String(md||'').split('\n'); let h='',list=null,tbl=null;
  const close=()=>{ if(list){h+='</'+list+'>';list=null} if(tbl){h+='</table>';tbl=null} };
  for(let i=0;i<L.length;i++){
    const l=L[i]; let m;
    if(/^\s*\|.*\|\s*$/.test(l)){
      if(/^\s*\|[\s:|-]+\|\s*$/.test(l)) continue;
      const cells=l.trim().replace(/^\||\|$/g,'').split('|').map(c=>c.trim());
      if(!tbl){close(); tbl=1; h+='<table><tr>'+cells.map(c=>'<th>'+inl(c)+'</th>').join('')+'</tr>'}
      else h+='<tr>'+cells.map(c=>'<td>'+inl(c)+'</td>').join('')+'</tr>';
      continue;
    }
    if(tbl){h+='</table>';tbl=null}
    if((m=l.match(/^(#{1,4})\s+(.*)/))){close(); h+='<h'+m[1].length+'>'+inl(m[2])+'</h'+m[1].length+'>'}
    else if((m=l.match(/^\s*[-*•]\s+(.*)/))){ if(list!=='ul'){close();h+='<ul>';list='ul'} h+='<li>'+inl(m[1])+'</li>' }
    else if((m=l.match(/^\s*\d+[.)]\s+(.*)/))){ if(list!=='ol'){close();h+='<ol>';list='ol'} h+='<li>'+inl(m[1])+'</li>' }
    else if(/^\s*---+\s*$/.test(l)){close();h+='<hr>'}
    else if(!l.trim()){close()}
    else {close();h+='<p>'+inl(l)+'</p>'}
  }
  close(); return h;
};
DC.docHtml=(title,md)=>'<!DOCTYPE html><html lang="ar" dir="rtl"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>'+esc(title)+'</title><style>body{font-family:Tahoma,Arial,sans-serif;max-width:800px;margin:24px auto;padding:0 16px;line-height:1.8;color:#111}h1,h2,h3{color:#5b21b6}table{border-collapse:collapse;width:100%}th,td{border:1px solid #bbb;padding:6px 8px;text-align:right}th{background:#f3e8ff}code{background:#eee;padding:1px 4px;border-radius:4px}@media print{body{margin:0}}</style></head><body><h1>'+esc(title)+'</h1>'+DC.md(md)+'</body></html>';
DC.docBlob=(title,md)=>new Blob(['\ufeff'+DC.docHtml(title,md)],{type:'application/msword'});
DC.htmlBlob=html=>new Blob([html],{type:'text/html'});
DC.safeName=(t,ext)=>String(t||'file').replace(/[^\w\u0600-\u06FF.-]+/g,'_').slice(0,40)+ext;

// ---------- PDF ----------
async function pdfjs(){
  await lib('pdfjs');
  if(!DC._w){ const t=await (await fetch('https://cdn.jsdelivr.net/npm/pdfjs-dist@3.11.174/build/pdf.worker.min.js')).text(); DC._w=URL.createObjectURL(new Blob([t],{type:'text/javascript'})); pdfjsLib.GlobalWorkerOptions.workerSrc=DC._w }
  return pdfjsLib;
}
DC.pdfMerge=async files=>{
  await lib('pdflib'); const out=await PDFLib.PDFDocument.create();
  for(const f of files){ const d=await PDFLib.PDFDocument.load(await readBuf(f),{ignoreEncryption:true}); (await out.copyPages(d,d.getPageIndices())).forEach(p=>out.addPage(p)) }
  return {blob:new Blob([await out.save()],{type:'application/pdf'}),name:'merged.pdf'};
};
function parseRange(s,n){
  const idx=[]; String(s).split(',').forEach(p=>{p=p.trim(); let m; if((m=p.match(/^(\d+)\s*-\s*(\d+)$/))){for(let i=+m[1];i<=Math.min(+m[2],n);i++) idx.push(i-1)} else if(/^\d+$/.test(p)&&+p<=n) idx.push(+p-1)});
  return idx.filter(i=>i>=0);
}
DC.pdfSplit=async(f,range)=>{
  await lib('pdflib'); const d=await PDFLib.PDFDocument.load(await readBuf(f),{ignoreEncryption:true});
  const idx=parseRange(range,d.getPageCount()); if(!idx.length) throw new Error('الصفحات مش مفهومة. اكتب زي: 1-3,5');
  const out=await PDFLib.PDFDocument.create(); (await out.copyPages(d,idx)).forEach(p=>out.addPage(p));
  return {blob:new Blob([await out.save()],{type:'application/pdf'}),name:'pages.pdf',pages:d.getPageCount()};
};
async function toJpegBytes(f,maxSide,q){
  const i=await DC.fileToImg(f), s=Math.min(1,maxSide/Math.max(i.width,i.height)), c=document.createElement('canvas');
  c.width=Math.round(i.width*s); c.height=Math.round(i.height*s); const x=c.getContext('2d'); x.fillStyle='#fff'; x.fillRect(0,0,c.width,c.height); x.drawImage(i,0,0,c.width,c.height);
  const b=await new Promise(r=>c.toBlob(r,'image/jpeg',q)); return {bytes:new Uint8Array(await b.arrayBuffer()),w:c.width,h:c.height};
}
DC.imagesToPdf=async files=>{
  await lib('pdflib'); const out=await PDFLib.PDFDocument.create();
  for(const f of files){ const j=await toJpegBytes(f,2000,.85); const im=await out.embedJpg(j.bytes); const p=out.addPage([j.w,j.h]); p.drawImage(im,{x:0,y:0,width:j.w,height:j.h}) }
  return {blob:new Blob([await out.save()],{type:'application/pdf'}),name:'images.pdf'};
};
DC.pdfText=async f=>{
  const P=await pdfjs(); const d=await P.getDocument({data:new Uint8Array(await readBuf(f))}).promise; let t='';
  for(let i=1;i<=d.numPages;i++){ const p=await d.getPage(i); const c=await p.getTextContent(); t+='--- صفحة '+i+' ---\n'+c.items.map(x=>x.str).join(' ')+'\n' }
  return t;
};
DC.pdfCompress=async f=>{
  const P=await pdfjs(); await lib('pdflib'); const d=await P.getDocument({data:new Uint8Array(await readBuf(f))}).promise; const out=await PDFLib.PDFDocument.create();
  for(let i=1;i<=d.numPages;i++){
    const p=await d.getPage(i), v=p.getViewport({scale:1.3}), c=document.createElement('canvas'); c.width=v.width; c.height=v.height;
    await p.render({canvasContext:c.getContext('2d'),viewport:v}).promise;
    const b=await new Promise(r=>c.toBlob(r,'image/jpeg',.6)); const im=await out.embedJpg(new Uint8Array(await b.arrayBuffer()));
    out.addPage([v.width,v.height]).drawImage(im,{x:0,y:0,width:v.width,height:v.height});
  }
  return {blob:new Blob([await out.save()],{type:'application/pdf'}),name:'compressed.pdf'};
};

// ---------- images: convert / resize ----------
DC.imgConvert=async(f,fmt,maxSide,q)=>{
  const i=await DC.fileToImg(f), s=Math.min(1,(maxSide||4000)/Math.max(i.width,i.height)), c=document.createElement('canvas');
  c.width=Math.round(i.width*s); c.height=Math.round(i.height*s); const x=c.getContext('2d');
  if(fmt==='jpeg'){x.fillStyle='#fff';x.fillRect(0,0,c.width,c.height)} x.drawImage(i,0,0,c.width,c.height);
  const b=await new Promise(r=>c.toBlob(r,'image/'+fmt,q||.85)); return {blob:b,name:'image.'+(fmt==='jpeg'?'jpg':fmt)};
};
DC.ocr=async f=>{ await lib('tess'); const r=await Tesseract.recognize(f,'eng+ara'); return r.data.text };

// ---------- zip ----------
DC.zip=async files=>{ await lib('jszip'); const z=new JSZip(); files.forEach(f=>z.file(f.name,f)); return {blob:await z.generateAsync({type:'blob',compression:'DEFLATE'}),name:'files.zip'} };
DC.unzip=async f=>{ await lib('jszip'); const z=await JSZip.loadAsync(await readBuf(f)); const out=[]; for(const n of Object.keys(z.files)){ if(z.files[n].dir) continue; out.push({name:n.split('/').pop(),blob:await z.files[n].async('blob')}) } return out };

// ---------- video: slideshow with captions, recorded in the browser ----------
function wrap(x,text,maxW){ const w=text.split(/\s+/),lines=[]; let cur=''; w.forEach(t=>{const tr=cur?cur+' '+t:t; if(x.measureText(tr).width>maxW&&cur){lines.push(cur);cur=t}else cur=tr}); if(cur)lines.push(cur); return lines }
DC.video=async(a,progress)=>{
  const scenes=(a.scenes||[]).slice(0,10); if(!scenes.length) throw new Error('مفيش مشاهد');
  const vertical=a.orientation!=='landscape', W=vertical?540:960, H=vertical?960:540;
  const imgs=[];
  for(let i=0;i<scenes.length;i++){
    progress&&progress('بجهز صورة المشهد '+(i+1)+'/'+scenes.length);
    let im=null;
    if(scenes[i].image_prompt){
      for(let t=0;t<2&&!im;t++){ try{ im=await Promise.race([loadImg(DC.imgUrl(scenes[i].image_prompt,i+7+t*100,W,H),true),sleep(45000).then(()=>{throw 0})]) }catch(e){} }
    }
    imgs.push(im);
  }
  const c=document.createElement('canvas'); c.width=W; c.height=H; const x=c.getContext('2d');
  const stream=c.captureStream(30);
  const mime=['video/webm;codecs=vp9','video/webm;codecs=vp8','video/webm','video/mp4'].find(m=>window.MediaRecorder&&MediaRecorder.isTypeSupported(m));
  if(!mime) throw new Error('المتصفح ده مش بيسجل فيديو');
  const rec=new MediaRecorder(stream,{mimeType:mime,videoBitsPerSecond:2500000}), chunks=[]; rec.ondataavailable=e=>e.data.size&&chunks.push(e.data);
  const done=new Promise(r=>rec.onstop=r);
  const cols=['#3b0764','#1e3a8a','#064e3b','#7c2d12','#581c87','#134e4a'];
  function draw(i,p,alpha){
    x.globalAlpha=alpha; const im=imgs[i];
    if(im){ const z=1+0.08*p, s=Math.max(W/im.width,H/im.height)*z, w=im.width*s,h=im.height*s; x.drawImage(im,(W-w)/2,(H-h)/2,w,h) }
    else { const g=x.createLinearGradient(0,0,W,H); g.addColorStop(0,cols[i%cols.length]); g.addColorStop(1,'#111'); x.fillStyle=g; x.fillRect(0,0,W,H) }
    const txt=String(scenes[i].text||''); if(txt){
      x.font='bold '+(vertical?34:36)+'px Tahoma,Arial,sans-serif'; x.direction='rtl'; x.textAlign='center';
      const lines=wrap(x,txt,W-70), lh=(vertical?46:48), bh=lines.length*lh+30, y0=H-bh-(vertical?90:30);
      x.fillStyle='rgba(0,0,0,.55)'; x.fillRect(25,y0,W-50,bh);
      x.fillStyle='#fff'; lines.forEach((l,k)=>x.fillText(l,W/2,y0+22+lh*(k+1)-12));
    }
    x.globalAlpha=1;
  }
  rec.start(); const t0=performance.now(); let total=0; const durs=scenes.map(s=>Math.min(10,Math.max(2,+s.seconds||5))*1000); durs.forEach(d=>total+=d);
  let acc=0;
  for(let i=0;i<scenes.length;i++){
    const d=durs[i], st=performance.now();
    while(true){
      const e=performance.now()-st; if(e>=d) break;
      const p=e/d; x.fillStyle='#000'; x.fillRect(0,0,W,H);
      if(i>0&&e<500){ draw(i-1,1,1); draw(i,0,e/500) } else draw(i,p,1);
      progress&&progress('بسجل الفيديو '+Math.round((acc+e)/total*100)+'%');
      await new Promise(r=>requestAnimationFrame(r));
    }
    acc+=d;
  }
  await sleep(150); rec.stop(); await done;
  const type=mime.split(';')[0]; return {blob:new Blob(chunks,{type}),name:'video.'+(type==='video/mp4'?'mp4':'webm'),w:W,h:H};
};

window.DC=DC;
})();
