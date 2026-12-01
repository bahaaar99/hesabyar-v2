const $=id=>document.getElementById(id);
const normalize=s=>String(s).replace(/[۰-۹]/g,c=>String(c.charCodeAt(0)-1776)).replace(/[٠-٩]/g,c=>String(c.charCodeAt(0)-1632)).replace(/[\u061c\u200e\u200f\u202a-\u202e\u2066-\u2069]/g,'').replace(/ي/g,'ی').replace(/ك/g,'ک').replace(/\u200c/g,' ');
export function parseReceipt(text){
 const lines=normalize(text).split(/\r?\n/).map(x=>x.trim()).filter(Boolean);
 const candidates=[];
 for(const line of lines){
  if(!/(?:مبلغ\s*(?:کل|نهایی|پرداختی|تراکنش)|جمع\s*(?:کل|نهایی)|قابل\s*پرداخت|مبلغ\s*واریز|\b(?:grand total|amount paid|total|amount)\b)/i.test(line)||/مالیات|تخفیف|جمع\s*جز|subtotal|tax|discount/i.test(line))continue;
  const matches=[...line.matchAll(/\d+(?:[,٬،]\d{3})*/g)];
  if(matches.length!==1)continue;
  let amount=Number(matches[0][0].replace(/[^0-9]/g,''));
  if(/\b(?:rial|irr)\b|ریال/i.test(line)){if(amount%10)continue;amount/=10;}
  else if(!/تومان|\b(?:toman|tmn)\b/i.test(line))continue;
  if(Number.isSafeInteger(amount)&&amount>0)candidates.push(amount);
 }
 const amounts=[...new Set(candidates)];
 const dates=[...new Set(lines.flatMap(line=>[...line.matchAll(/\b(?:1[34]\d{2}|20\d{2})[/.\-]\d{1,2}[/.\-]\d{1,2}\b/g)].map(m=>m[0])))];
 let date=dates.length===1?dates[0]:'';
 const titles=lines.filter(l=>/^(?:شرح|توضیحات|نام\s*(?:فروشگاه|پرداخت کننده)|description|merchant|payer)\s*[:：]/i.test(l)).map(l=>l.replace(/^[^:：]+[:：]\s*/,'').trim()).filter(Boolean);
 return {amount:amounts.length===1?String(amounts[0]):'',date,title:titles.length===1?titles[0]:''};
}
let generation=0;
function reset(){generation++;$('receiptSuggestion').hidden=true;$('receiptStatus').textContent='';$('readReceipt').disabled=false}
$('entryDialog').addEventListener('close',reset);
for(const id of ['entryImage','entryCamera'])$(id).addEventListener('change',reset);
const observer=new MutationObserver(reset);observer.observe($('imagePreview'),{childList:true,subtree:true});
$('readReceipt').onclick=async()=>{
 const img=$('imagePreview').querySelector('img');if(!img){$('receiptStatus').textContent='ابتدا عکس رسید را انتخاب کنید.';return;}
 const source=img.src,run=++generation;let worker;let timer;
 $('readReceipt').disabled=true;$('receiptSuggestion').hidden=true;$('receiptStatus').textContent='در حال خواندن عکس…';
 try{
  const lang=$('receiptLang').value.split('+');
  const creating=globalThis.Tesseract.createWorker(lang,1,{workerBlobURL:false,...(lang.length===1?{langPath:new URL('./',import.meta.url).href}:{}),workerPath:new URL('./worker.min.js',import.meta.url).href,corePath:new URL('./tesseract-core-lstm.js',import.meta.url).href,logger:m=>{if(run===generation)$('receiptStatus').textContent='در حال خواندن عکس… '+Math.round((m.progress||0)*100)+'٪';}});
  creating.then(w=>{if(run!==generation)w.terminate()}).catch(()=>{});
  worker=await Promise.race([creating,new Promise((_,reject)=>{timer=setTimeout(()=>reject(Error('بارگذاری OCR طول کشید؛ اینترنت و زبان را بررسی کنید.')),90000)})]);
  clearTimeout(timer);if(run!==generation)return;
  const {data}=await worker.recognize(source);if(run!==generation)return;
  const result=parseReceipt(data.text);
  $('receiptRaw').value=data.text;
  $('receiptAmount').value=result.amount;
  const iso=result.date&&globalThis.toIsoDate(result.date);
  $('receiptDate').value=iso?globalThis.jalaliDisplay(iso):'';
  $('receiptTitle').value=result.title;
  $('receiptSuggestion').hidden=false;
  $('receiptStatus').textContent='متن خوانده شد. موارد نامشخص را دستی تکمیل کنید.';
 }catch(e){if(run===generation)$('receiptStatus').textContent='خطا: '+e.message;}
 finally{clearTimeout(timer);if(worker)await worker.terminate();if(run===generation)$('readReceipt').disabled=false;}
};
$('applyReceipt').onclick=()=>{
 const amount=normalize($('receiptAmount').value).replace(/[,٬،\s]/g,'');
 const date=$('receiptDate').value.trim(),title=$('receiptTitle').value.trim();
 if(amount&&(!/^\d+$/.test(amount)||!Number.isSafeInteger(Number(amount))||Number(amount)<=0)){$('receiptStatus').textContent='مبلغ پیشنهادی معتبر نیست.';return;}
 if(date&&!globalThis.validJalaliDate(date)){$('receiptStatus').textContent='تاریخ شمسی پیشنهادی معتبر نیست.';return;}
 if(amount)$('entryAmount').value=amount;
 if(date)$('entryDate').value=date;
 if(title)$('entryTitle').value=title;
 $('receiptStatus').textContent='فیلدها پر شدند؛ قبل از ذخیره حتماً بررسی کنید.';
};

