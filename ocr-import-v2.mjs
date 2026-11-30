import * as pdfjs from './pdf.min.mjs';
pdfjs.GlobalWorkerOptions.workerSrc = new URL('./pdf.worker.min.mjs',import.meta.url).href;
const $=id=>document.getElementById(id);
const digits=s=>s.replace(/[۰-۹]/g,c=>String(c.charCodeAt(0)-1776)).replace(/[٠-٩]/g,c=>String(c.charCodeAt(0)-1632));
const quote=s=>'"'+String(s).replaceAll('"','""')+'"';
export function suggest(lines){
 const rows=[];
 for(const original of lines){
  const line=digits(original).replace(/[\u200e\u200f\u202a-\u202e]/g,'').trim();
  if(/جمع|مانده|مجموع|خلاصه/.test(line))continue;
  const date=line.match(/\b\d{4}[/.\-]\d{1,2}[/.\-]\d{1,2}\b/);
  const types=[...line.matchAll(/واریزی|دریافتی|درآمد|هزینه|خرج|برداشت|\bincome\b|\bexpense\b/gi)];
  if(!date||types.length!==1)continue;
  const type=types[0][0];
  let rest=line.replace(date[0],' ').replace(type,' ').trim();
  const amounts=[...rest.matchAll(/(?:\d{1,3}(?:[,٬،]\d{3})+|\d+)(?:\s*(?:تومان|ریال))?/g)];
  if(amounts.length!==1||/ریال/.test(amounts[0][0]))continue;
  const amount=amounts[0][0].replace(/[^0-9]/g,'');
  const title=rest.replace(amounts[0][0],'').replace(/^[\s|:;،-]+|[\s|:;،-]+$/g,'').trim();
  if(title&&Number(amount)>0)rows.push([date[0],type,title,amount]);
 }
 return rows;
}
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
  $('historyFile').value='';
  $('historyPaste').value=[['تاریخ','نوع','عنوان','مبلغ (تومان)'],...rows].map(r=>r.map(quote).join(',')).join('\n');
  $('historyPaste').dispatchEvent(new Event('input',{bubbles:true}));
  $('pdfStatus').textContent=rows.length+' ردیف پیشنهادی از '+lines.length+' خط استخراج شد. همه مبالغ، تاریخ‌ها و ردیف‌های جاافتاده را با اصل PDF بررسی کنید؛ سپس پیش‌نمایش را بزنید.'+(rows.length?'':' قالب جدول آماده است؛ ردیف‌ها را با استفاده از متن استخراج‌شده تکمیل کنید.');
 }catch(e){$('pdfStatus').textContent='خطا: '+e.message;}
 finally{btn.disabled=false;if(worker)await worker.terminate();if(doc)await doc.destroy();}
}
$('pdfRead').addEventListener('click',read);
