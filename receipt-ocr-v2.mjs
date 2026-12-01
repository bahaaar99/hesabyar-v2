const $=id=>document.getElementById(id);
const normalize=s=>String(s).replace(/[۰-۹]/g,c=>String(c.charCodeAt(0)-1776)).replace(/[٠-٩]/g,c=>String(c.charCodeAt(0)-1632)).replace(/[\u061c\u200e\u200f\u202a-\u202e\u2066-\u2069]/g,'').replace(/ي/g,'ی').replace(/ك/g,'ک').replace(/\u200c/g,' ');
export function parseReceipt(text){
 const lines=normalize(text).split(/\r?\n/).map(x=>x.trim()).filter(Boolean);
 const candidates=[];
 for(let ix=0;ix<lines.length;ix++){
  let line=lines[ix];const next=lines[ix+1]||"";if(/^[\s:：]*(?:ریال|تومان|rial|irr|toman)[\s:：]*$/i.test(next))line+=" "+next;
  if(!/(?:مبلغ(?:\s*(?:کل|نهایی|پرداختی|تراکنش))?|جمع\s*(?:کل|نهایی)|قابل\s*پرداخت|مبلغ\s*واریز|\b(?:grand total|amount paid|total|amount)\b)/i.test(line)&&!/^\s*\d{1,3}(?:[,٬،]\d{3})+\s*[:：]?\s*(?:ریال|تومان|rial|irr|toman)\s*$/i.test(line)||/مالیات|تخفیف|جمع\s*جز|subtotal|tax|discount/i.test(line))continue;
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
 const merchant=lines.find(l=>/میوه\s*فروشی|سوپر\s*مارکت|فروشگاه|داروخانه|نانوایی/.test(l)&&!/(?:مبلغ|تاریخ|پایانه|مرجع)/.test(l));
 return {amount:amounts.length===1?String(amounts[0]):'',date,title:titles.length===1?titles[0]:merchant?merchant.replace(/\d{5,}/g,'').trim():''};
}
let generation=0,activeWorker=null;
function stopWorker(){const w=activeWorker;activeWorker=null;if(w)w.terminate().catch(()=>{});}
function reset(){generation++;stopWorker();$('receiptSuggestion').hidden=true;$('receiptStatus').textContent='';$('readReceipt').disabled=false;$('cancelReceipt').hidden=true;}
$('entryDialog').addEventListener('close',reset);
for(const id of ['entryImage','entryCamera'])$(id).addEventListener('change',reset);
const observer=new MutationObserver(reset);observer.observe($('imagePreview'),{childList:true,subtree:true});
$('cancelReceipt').onclick=()=>{reset();$('receiptStatus').textContent='خواندن عکس لغو شد. می‌توانید اطلاعات را دستی وارد یا دوباره تلاش کنید.';};
function bounded(p,ms,message){let timer;return Promise.race([p,new Promise((_,reject)=>{timer=setTimeout(()=>reject(Error(message)),ms)})]).finally(()=>clearTimeout(timer))}
function contrastImage(img){
 const cv=document.createElement('canvas'),scale=Math.min(1,1600/Math.max(img.naturalWidth,img.naturalHeight));cv.width=Math.max(1,Math.round(img.naturalWidth*scale));cv.height=Math.max(1,Math.round(img.naturalHeight*scale));const c=cv.getContext('2d',{willReadFrequently:true});c.drawImage(img,0,0,cv.width,cv.height);const im=c.getImageData(0,0,cv.width,cv.height),a=im.data,h=new Uint32Array(256);
 for(let j=0;j<a.length;j+=4){const x=Math.round(.299*a[j]+.587*a[j+1]+.114*a[j+2]);a[j]=a[j+1]=a[j+2]=x;h[x]++}
 const cutoff=cv.width*cv.height*.02;let lo=0,hi=255,n=0;while(lo<255&&(n+=h[lo])<cutoff)lo++;n=0;while(hi>0&&(n+=h[hi])<cutoff)hi--;
 if(hi>lo+10)for(let j=0;j<a.length;j+=4){const v=Math.max(0,Math.min(255,(a[j]-lo)*255/(hi-lo)));a[j]=a[j+1]=a[j+2]=v}c.putImageData(im,0,0);return cv;
}
$('readReceipt').onclick=async()=>{
 const img=$('imagePreview').querySelector('img');if(!img){$('receiptStatus').textContent='ابتدا عکس رسید را انتخاب کنید.';return;}
 const run=++generation;let worker;
 $('readReceipt').disabled=true;$('cancelReceipt').hidden=false;$('receiptSuggestion').hidden=true;$('receiptStatus').textContent='در حال آماده‌سازی موتور OCR…';
 try{
  const lang=$('receiptLang').value.split('+');
  const stage={'loading tesseract core':'بارگذاری موتور','initializing tesseract':'آماده‌سازی موتور','loading language traineddata':'بارگذاری مدل زبان','initializing api':'آماده‌سازی زبان','recognizing text':'تشخیص متن'};
  const creating=globalThis.Tesseract.createWorker(lang,1,{workerBlobURL:false,langPath:new URL('./',import.meta.url).href,workerPath:new URL('./worker.min.js',import.meta.url).href,corePath:new URL('./tesseract-core-lstm.js',import.meta.url).href,logger:m=>{if(run===generation)$('receiptStatus').textContent=(stage[m.status]||'آماده‌سازی')+'… '+Math.round((m.progress||0)*100)+'٪';}});
  creating.then(w=>{if(run!==generation)w.terminate().catch(()=>{})}).catch(()=>{});
  worker=await bounded(creating,45000,'بارگذاری موتور بیش از ۴۵ ثانیه طول کشید؛ دوباره تلاش کنید.');if(run!==generation){worker.terminate().catch(()=>{});return;}activeWorker=worker;
  let cv=contrastImage(img);
  await worker.setParameters({tessedit_pageseg_mode:'11'});
  let resultData=await bounded(worker.recognize(cv),45000,'تشخیص عکس بیش از ۴۵ ثانیه طول کشید؛ عکس واضح‌تر یا کوچک‌تر انتخاب کنید.');if(run!==generation)return;
  let text=resultData.data.text,r=parseReceipt(text);
  if(!r.amount||!r.date){await worker.setParameters({tessedit_pageseg_mode:'6'});const alt=await bounded(worker.recognize(cv),45000,'تشخیص دوم طول کشید؛ متن اولیه را دستی بررسی کنید.').catch(()=>null);if(run!==generation)return;if(alt){const b=parseReceipt(alt.data.text);for(const k of ['amount','date','title']){if(!r[k])r[k]=b[k];else if(k!=='title'&&b[k]&&r[k]!==b[k])r[k]=''}text+='\n---\n'+alt.data.text;}}
  cv.width=cv.height=0;$('receiptRaw').value=text;$('receiptAmount').value=r.amount;
  const iso=r.date&&globalThis.toIsoDate(r.date);$('receiptDate').value=iso?globalThis.jalaliDisplay(iso):'';$('receiptTitle').value=r.title;$('receiptSuggestion').hidden=false;
  $('receiptStatus').textContent='متن خوانده شد. پیشنهادها را با اصل عکس تطبیق دهید؛ موارد نامشخص را دستی تکمیل کنید.';
 }catch(e){if(run===generation){generation++;$('receiptStatus').textContent='خطا: '+e.message;$('readReceipt').disabled=false;$('cancelReceipt').hidden=true;}}
 finally{if(worker){if(activeWorker===worker)activeWorker=null;worker.terminate().catch(()=>{});}if(run===generation){$('readReceipt').disabled=false;$('cancelReceipt').hidden=true;}}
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


