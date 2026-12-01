import * as pdfjs from './pdf.min.mjs';
pdfjs.GlobalWorkerOptions.workerSrc = new URL('./pdf.worker.min.mjs',import.meta.url).href;
const $=id=>document.getElementById(id);
const digits=s=>s.replace(/[۰-۹]/g,c=>String(c.charCodeAt(0)-1776)).replace(/[٠-٩]/g,c=>String(c.charCodeAt(0)-1632));
const quote=s=>'"'+String(s).replaceAll('"','""')+'"';
// Only infer transaction rows from explicit transaction lines or detail tables.
const clean=s=>digits(String(s)).replace(/[\u061c\u200e\u200f\u202a-\u202e\u2066-\u2069]/g,'').replace(/ي/g,'ی').replace(/ك/g,'ک').replace(/\s+/g,' ').trim();
const summary=/(?:جمع|مانده|مجموع|خلاصه|خالصه|تفکیک|مقایسه|کل مخارج|کل هزینه|کل دریافت|تعداد پرداخت|سهم از|درصد|غیرنقدی|اهدایی|تجمیع|گزارش تفصیلی|گزارش جامع|گزارش ویژه)/;
const typeRe=/واریزی|دریافتی|درآمد|هزینه|خرج|برداشت|\bincome\b|\bexpense\b/i;
const typeOf=s=>/واریز|دریافت|درآمد|پرداخت.کننده|income/i.test(s)?'income':/هزینه|خرج|برداشت|خرید|expense/i.test(s)?'expense':'';
export function suggest(lines){
 const rows=[];let mode='',table=false,detail=false;
 const hasAppendices=lines.some(l=>/پیوست/.test(l));
 const years=[...new Set(lines.filter(s=>/دوره|گزارش|سال|ماه/.test(s)).flatMap(s=>[...clean(s).matchAll(/\b(1[34]\d{2})\b/g)].map(m=>m[1])))];
 const year=years.length===1?years[0]:'';
 for(const original of lines){
  const line=clean(original);if(!line)continue;
  if(/پیوست|جزئیات|فهرست/.test(line)&&!summary.test(line)){detail=true;table=false;mode=typeOf(line);continue;}
  if(/تاریخ|ردیف/.test(line)&&/مبلغ/.test(line)&&/نام|شرح|عنوان|پرداخت|هزینه/.test(line)&&!summary.test(line)){table=true;mode=typeOf(line)||mode;continue;}
  if(summary.test(line)){if(!/گزارش.*(مدرسه|مالی)/.test(line)){table=false;detail=false;mode='';}continue;}
  if(/^(?:[0-9]+\s*[.ـ–-]\s*)?(?:وضعیت|موضوع|شاخص|دسته هزینه|جمع بندی)/.test(line)) {table=false;detail=false;mode='';continue;}
  const full=line.match(/\b\d{4}[/.\-]\d{1,2}[/.\-]\d{1,2}\b/);
  const short=!full&&line.match(/(?:^|\s)(\d{1,2}[/.\-]\d{1,2})(?=\s|$)/);
  const typ=line.match(typeRe);
  const inTable=table&&!!mode;
  if(hasAppendices&&!inTable)continue;
  if(!inTable&&!full&&!short&&!typ)continue;
  // An explicit financial date and type, or a row in a detail table, is actionable.
  if(!inTable&&!(full||short||typ))continue;
  let rest=line, date='';
  if(full){date=full[0];rest=rest.replace(full[0],' ');}
  else if(short){date=year?year+'/'+short[1].replace(/[.\-]/g,'/') :short[1];rest=rest.replace(short[0],' ');}
  else if(inTable){rest=rest.replace(/^\d+\s+(?=\D)/,'').replace(/^نامشخص\s*/,'');}
  const amounts=[...rest.matchAll(/(?:\d{1,3}(?:[,٬،]\d{3})+|\d+)(?:\s*(?:تومان|ریال))?/g)];
  const end=rest.match(/(?:^|\s)(\d{1,3}(?:[,٬،]\d{3})+|\d+)(?:\s*(تومان|ریال))?\s*$/);
  let amount='',chosen=end&&end[2]!=='ریال'?end[1]:amounts.length===1&&!/ریال/.test(amounts[0][0])?amounts[0][0]:'';
  if(chosen){amount=chosen.replace(/[^0-9]/g,'');const n=rest.lastIndexOf(chosen);rest=rest.slice(0,n)+' '+rest.slice(n+chosen.length);}
  if(!inTable&&typ)rest=rest.replace(typ[0],' ');
  const type=inTable?mode:typ?typeOf(typ[0]):'';
  const title=rest.replace(/تومان|ریال/g,'').replace(/^[\s|:;،-]+|[\s|:;،-]+$/g,'').trim();
  if(!inTable&&!(full||short)&&(!type||!amount))continue;
  if(!title&& !amount)continue;
  if(inTable&&!date&&!amount&&!detail)continue;
  rows.push({date,type,title,amount,source:line,selected:!!(date&&/^\d{4}/.test(date)&&type&&title&&amount)});
 }
 return rows;
}
const header=['تاریخ','نوع','عنوان','مبلغ (تومان)'];
let rowsUI=[];
function syncTable(){
 const selected=rowsUI.filter(r=>r.check.checked);
 $('historyFile').value='';
 $('historyPaste').value=[header,...selected.map(r=>r.fields.map(x=>x.value.trim()))].map(r=>r.map(quote).join(',')).join('\n');
 $('historyPaste').dispatchEvent(new Event('input',{bubbles:true}));
 $('pdfRowCount').textContent=selected.length+' ردیف انتخاب‌شده از '+rowsUI.length+' ردیف؛ ردیف‌های ناقص را تکمیل و تیک بزنید.';
}
function addRow(row={}){
 const box=document.createElement('article');box.className='entry';
 const src=document.createElement('p');src.className='hint';src.textContent=row.source||'ردیف دستی';box.append(src);
 const lbl=document.createElement('label');const check=document.createElement('input');check.type='checkbox';check.checked=!!row.selected;lbl.append(check,document.createTextNode(' انتخاب برای ورود'));box.append(lbl);
 const grid=document.createElement('div');grid.className='form-grid';let fields=[];
 for(const [label,key,placeholder] of [['تاریخ','date','۱۴۰۵/۰۸/۱۵'],['نوع','type',''],['عنوان','title','شرح یا نام'],['مبلغ (تومان)','amount','مبلغ کامل']]){
  const l=document.createElement('label');l.textContent=label;const el=document.createElement(key==='type'?'select':'input');
  if(key==='type'){for(const [v,t] of [['','انتخاب نوع'],['income','واریزی'],['expense','هزینه']]){const o=document.createElement('option');o.value=v;o.textContent=t;el.append(o);}}
  else{el.type='text';el.placeholder=placeholder;if(key==='amount')el.inputMode='numeric';}
  el.value=row[key]||'';el.addEventListener('input',syncTable);l.append(el);grid.append(l);fields.push(el);
 }
 box.append(grid);check.addEventListener('change',syncTable);
 const rm=document.createElement('button');rm.type='button';rm.className='secondary';rm.textContent='حذف این پیشنهاد';rm.onclick=()=>{rowsUI=rowsUI.filter(r=>r.box!==box);box.remove();syncTable()};box.append(rm);
 $('pdfRows').append(box);rowsUI.push({check,fields,box});syncTable();
}
function showRows(rows){$('bulkDateStatus').textContent='';rowsUI=[];$('pdfRows').replaceChildren();for(const r of rows.slice(0,3000))addRow(r);syncTable();}
function bulkSetDate(missingOnly){
 const raw=$('bulkDate').value.trim(),normalized=typeof globalThis.toIsoDate==='function'?globalThis.toIsoDate(raw):null;
 if(!normalized||!/^1[34]\d{2}[/.-]/.test(digits(raw))){$('bulkDateStatus').textContent='تاریخ شمسی معتبر وارد کنید؛ مثال ۱۴۰۵/۰۸/۱۵.';return;}
 const targets=rowsUI.filter(r=>missingOnly?!r.fields[0].value.trim()||!globalThis.toIsoDate(r.fields[0].value):r.check.checked);
 if(!targets.length){$('bulkDateStatus').textContent='هیچ ردیفی برای این عملیات وجود ندارد.';return;}
 if(!missingOnly&&!confirm('تاریخ '+targets.length+' ردیف انتخاب‌شده تغییر کند؟'))return;
 for(const r of targets){r.fields[0].value=raw;if(r.fields.slice(1).every(x=>x.value.trim()))r.check.checked=true;}
 syncTable();$('bulkDateStatus').textContent='تاریخ '+targets.length+' ردیف تکمیل شد؛ پیش‌نمایش را بررسی کنید.';
}
$('dateMissing').onclick=()=>bulkSetDate(true);
$('dateChosen').onclick=()=>bulkSetDate(false);
$('pdfSelectAll').onclick=()=>{rowsUI.forEach(r=>r.check.checked=true);syncTable()};
$('pdfDeselectAll').onclick=()=>{rowsUI.forEach(r=>r.check.checked=false);syncTable()};
$('pdfDeleteChosen').onclick=()=>{const picked=rowsUI.filter(r=>r.check.checked);if(!picked.length)return;if(!confirm('تعداد '+picked.length+' پیشنهاد از پیش‌نمایش حذف شوند؟ تراکنش‌های ثبت‌شده تغییری نمی‌کنند.'))return;for(const r of picked)r.box.remove();rowsUI=rowsUI.filter(r=>!r.check.checked);syncTable()};
$('pdfAddRow').onclick=()=>{addRow();};
$('pdfApplyRows').onclick=()=>{syncTable();$('previewHistory').click();$('historyPreview').scrollIntoView({block:'center',behavior:'smooth'});};
async function read(){
 const file=$('pdfFile').files[0]; if(!file){$('pdfStatus').textContent='فایل PDF را انتخاب کنید.';return;}
 const btn=$('pdfRead');btn.disabled=true; $('pdfStatus').textContent='در حال استخراج محلی…';$('pdfRaw').value='';
 let doc, worker;
 const ocr=async image=>{
  if(!worker){
   const lang=$('ocrLang').value.split('+');
   if(!globalThis.Tesseract)throw Error('موتور OCR بارگذاری نشده است. صفحه را تازه کنید.');
   worker=await Promise.race([globalThis.Tesseract.createWorker(lang,1,{workerBlobURL:false,...(lang.length===1&&lang[0]==='eng'?{langPath:new URL('./',import.meta.url).href}:{}),workerPath:new URL('./worker.min.js',import.meta.url).href,corePath:new URL('./tesseract-core-lstm.js',import.meta.url).href,logger:m=>{$('pdfStatus').textContent='در حال OCR… '+m.status+' '+Math.round((m.progress||0)*100)+'%';}}),new Promise((_,reject)=>setTimeout(()=>reject(Error('بارگذاری OCR طولانی شد. اتصال اینترنت و زبان را بررسی کنید.')),90000))]);
  }
  const {data}=await worker.recognize(image);return data.text.split(/\r?\n/).map(x=>x.trim()).filter(Boolean);
 };
 try {
  if(file.size>25*1024*1024)throw Error('حداکثر حجم PDF بیست و پنج مگابایت است.');
  const lines=[];
  if(file.type.startsWith('image/')||/\.(png|jpe?g|webp)$/i.test(file.name)){
   lines.push(...await ocr(file));
  }else{
  doc=await pdfjs.getDocument({data:new Uint8Array(await file.arrayBuffer()),isEvalSupported:false,disableFontFace:true,useSystemFonts:false,enableXfa:false}).promise;
  if(doc.numPages>100)throw Error('حداکثر ۱۰۰ صفحه در هر بار.');
  if(doc.numPages>30)throw Error('حداکثر ۳۰ صفحه در هر بار.');
  for(let i=1;i<=doc.numPages;i++){
   const page=await doc.getPage(i), text=await page.getTextContent();
   const groups=[];
   for(const item of text.items){
    if(!item.str?.trim())continue;
    let g=groups.find(x=>Math.abs(x.y-item.transform[5])<=3);
    if(!g){g={y:item.transform[5],items:[]};groups.push(g);}
    g.items.push(item);
   }
   groups.sort((a,b)=>b.y-a.y);
   if(groups.length){for(const g of groups)lines.push(g.items.map(x=>x.str).join(' '));}
   else {const vp=page.getViewport({scale:2});const canvas=document.createElement('canvas');canvas.width=vp.width;canvas.height=vp.height;if(canvas.width*canvas.height>16000000)throw Error('ابعاد صفحه بیش از حد بزرگ است.');await page.render({canvasContext:canvas.getContext('2d'),viewport:vp,canvas}).promise;lines.push(...await ocr(canvas));canvas.width=canvas.height=0;}
   page.cleanup();
  }
  }
  $('pdfRaw').value=lines.join('\n');
  if(!lines.length)throw Error('متن قابل استخراج نیست. تصویر واضح‌تری انتخاب کنید یا زبان OCR را بررسی کنید.');
  const rows=suggest(lines);
  if($('historyPaste').value.trim()&&!confirm('جدول فعلی در کادر ورود با پیشنهاد PDF جایگزین شود؟ هیچ تراکنش ذخیره‌شده‌ای حذف نمی‌شود.'))return;
  showRows(rows);
  $('pdfStatus').textContent=rows.length+' ردیف پیشنهادی از '+lines.length+' خط. ردیف‌های ناقص را تکمیل کنید و سپس «بررسی ردیف‌های انتخاب‌شده» را بزنید. جمع کل و خلاصه گزارش وارد نمی‌شوند.'+(rows.length?'':' هیچ ردیف قابل تشخیصی نبود؛ با دکمه افزودن ردیف، متن را دستی وارد کنید.');
 }catch(e){$('pdfStatus').textContent='خطا: '+e.message;}
 finally{btn.disabled=false;if(worker)await worker.terminate();if(doc)await doc.destroy();}
}
$('pdfRead').addEventListener('click',read);

