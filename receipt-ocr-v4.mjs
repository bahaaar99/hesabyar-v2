const $=id=>document.getElementById(id);
const normalize=s=>String(s).replace(/[۰-۹]/g,c=>String(c.charCodeAt(0)-1776)).replace(/[٠-٩]/g,c=>String(c.charCodeAt(0)-1632)).replace(/[\u061c\u200e\u200f\u202a-\u202e\u2066-\u2069]/g,'').replace(/ي/g,'ی').replace(/ك/g,'ک').replace(/\u200c/g,' ');
export function parseReceipt(text){
 const lines=normalize(text).split(/\r?\n/).map(x=>x.trim()).filter(Boolean);
 const candidates=[];
 for(let ix=0;ix<lines.length;ix++){
  let line=lines[ix];const next=lines[ix+1]||"";if(/^[\s:：]*(?:ریال|تومان|rial|irr|toman)[\s:：]*$/i.test(next))line+=" "+next;
  if(!/(?:مبلغ(?:\s*(?:کل|نهایی|پرداختی|تراکنش|خرید))?|جمع\s*(?:کل|نهایی)|قابل\s*پرداخت|مبلغ\s*واریز|\b(?:grand total|amount paid|total|amount)\b)/i.test(line)&&!/^\s*\d{1,3}(?:[,٬،]\d{3})+\s*[:：]?\s*(?:ریال|تومان|rial|irr|toman)\s*$/i.test(line)||/مالیات|تخفیف|جمع\s*جز|subtotal|tax|discount/i.test(line))continue;
  const matches=[...line.matchAll(/\d+(?:[,٬،]\d{3})*/g)];
  if(matches.length!==1)continue;
  let amount=Number(matches[0][0].replace(/[^0-9]/g,''));
  if(/\b(?:rial|irr)\b|ریال/i.test(line)){if(amount%10)continue;amount/=10;}
  else if(!/تومان|\b(?:toman|tmn)\b/i.test(line))continue;
  if(Number.isSafeInteger(amount)&&amount>0)candidates.push(amount);
 }
 const amounts=[...new Set(candidates)];
 const dates=[...new Set(lines.flatMap(line=>[...line.matchAll(/\b(?:1[34]\d{2}|20\d{2})[/.\-]\d{1,2}[/.\-]\d{1,2}\b/g)].map(m=>m[0])))];
 const currentYear=Number(new Intl.DateTimeFormat('en-US-u-ca-persian',{year:'numeric'}).format(new Date()).match(/\d{4}/)?.[0]||1405);
 const plausible=dates.filter(d=>{const y=Number(d.slice(0,4));return y>=1900?y>=new Date().getFullYear()-10&&y<=new Date().getFullYear()+1:y>=currentYear-10&&y<=currentYear+1;});
 let date=plausible.length===1?plausible[0]:'';
 const titles=lines.filter(l=>/^(?:شرح|توضیحات|نام\s*(?:فروشگاه|پرداخت کننده)|description|merchant|payer)\s*[:：]/i.test(l)).map(l=>l.replace(/^[^:：]+[:：]\s*/,'').trim()).filter(Boolean);
 const merchant=lines.find(l=>/میوه\s*فروشی|سوپر\s*مارکت|فروشگاه|داروخانه|نانوایی|نانوایی|نانوای/.test(l)&&!/(?:مبلغ|تاریخ|پایانه|مرجع)/.test(l));
 return {amount:amounts.length===1?String(amounts[0]):'',date,title:titles.length===1?titles[0]:merchant?merchant.replace(/\d{5,}/g,'').trim():''};
}
let generation=0,activeWorker=null;
function stopWorker(){const w=activeWorker;activeWorker=null;if(w)w.terminate().catch(()=>{});}
let region=null,dragStart=null;
function reset(){generation++;stopWorker();region=null;$('amountCropPanel').hidden=true;$('cropOptions').replaceChildren();$('cropStatus').textContent='';$('readAmountRegion').disabled=false;$('selectAmountRegion').disabled=false;for(const id of ['receiptRaw','receiptAmount','receiptDate','receiptTitle'])$(id).value='';$('receiptSuggestion').hidden=true;$('receiptStatus').textContent='';$('readReceipt').disabled=false;$('cancelReceipt').hidden=true;}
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
 $('readReceipt').disabled=true;$('readAmountRegion').disabled=true;$('selectAmountRegion').disabled=true;$('cancelReceipt').hidden=false;$('receiptSuggestion').hidden=true;$('receiptStatus').textContent='در حال آماده‌سازی موتور OCR…';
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
 }catch(e){if(run===generation){generation++;$('receiptStatus').textContent='خطا: '+e.message;$('readReceipt').disabled=false;$('readAmountRegion').disabled=false;$('selectAmountRegion').disabled=false;$('cancelReceipt').hidden=true;}}
 finally{if(worker){if(activeWorker===worker)activeWorker=null;worker.terminate().catch(()=>{});}if(run===generation){$('readReceipt').disabled=false;$('readAmountRegion').disabled=false;$('selectAmountRegion').disabled=false;$('cancelReceipt').hidden=true;}}
};

const cropCanvas=$('amountCropCanvas');
function drawCrop(){
 const img=$('imagePreview').querySelector('img');if(!img)return;
 if(!cropCanvas.width||!cropCanvas.height){cropCanvas.width=img.naturalWidth;cropCanvas.height=img.naturalHeight;}
 const c=cropCanvas.getContext('2d');c.drawImage(img,0,0,cropCanvas.width,cropCanvas.height);
 if(region){c.strokeStyle='#ed572e';c.lineWidth=Math.max(3,cropCanvas.width/160);c.strokeRect(region.x,region.y,region.w,region.h);}
}
function point(e){const r=cropCanvas.getBoundingClientRect();return {x:Math.max(0,Math.min(cropCanvas.width,(e.clientX-r.left)*cropCanvas.width/r.width)),y:Math.max(0,Math.min(cropCanvas.height,(e.clientY-r.top)*cropCanvas.height/r.height))};}
function setRegion(a,b){region={x:Math.min(a.x,b.x),y:Math.min(a.y,b.y),w:Math.abs(a.x-b.x),h:Math.abs(a.y-b.y)};drawCrop();}
cropCanvas.addEventListener('pointerdown',e=>{dragStart=point(e);cropCanvas.setPointerCapture(e.pointerId);e.preventDefault();});
cropCanvas.addEventListener('pointermove',e=>{if(dragStart)setRegion(dragStart,point(e));});
cropCanvas.addEventListener('pointerup',e=>{if(dragStart)setRegion(dragStart,point(e));dragStart=null;});
cropCanvas.addEventListener('pointercancel',()=>{dragStart=null;});
$('selectAmountRegion').onclick=()=>{const img=$('imagePreview').querySelector('img');if(!img){$('receiptStatus').textContent='ابتدا عکس رسید را انتخاب کنید.';return;}$('amountCropPanel').hidden=false;region=null;cropCanvas.width=img.naturalWidth;cropCanvas.height=img.naturalHeight;drawCrop();$('amountCropPanel').scrollIntoView({block:'center',behavior:'smooth'});};
function numericCrop(img,r,channel,threshold){
 const c=document.createElement('canvas');const scale=Math.min(8,Math.max(2,800/r.w),1600/Math.max(r.w,r.h));c.width=Math.max(1,Math.round(r.w*scale));c.height=Math.max(1,Math.round(r.h*scale));const ctx=c.getContext('2d',{willReadFrequently:true});ctx.imageSmoothingEnabled=true;ctx.imageSmoothingQuality='high';ctx.drawImage(img,r.x,r.y,r.w,r.h,0,0,c.width,c.height);
 const im=ctx.getImageData(0,0,c.width,c.height),a=im.data,h=new Uint32Array(256);for(let j=0;j<a.length;j+=4){const v=channel==='r'?a[j]:Math.round(.299*a[j]+.587*a[j+1]+.114*a[j+2]);a[j]=a[j+1]=a[j+2]=v;h[v]++;}
 let lo=0,hi=255,n=0,cut=c.width*c.height*.01;while(lo<255&&(n+=h[lo])<cut)lo++;n=0;while(hi>0&&(n+=h[hi])<cut)hi--;for(let j=0;j<a.length;j+=4){const v=(a[j]-lo)*255/Math.max(1,hi-lo)>threshold?255:0;a[j]=a[j+1]=a[j+2]=v;}ctx.putImageData(im,0,0);return c;
}
export function cropAmount(text,unit){const n=normalize(text).trim().replace(/\s/g,'');if(!/^(?:\d{1,3}(?:[,٬،]\d{3})+|\d{1,10})$/.test(n))return null;let v=Number(n.replace(/[,٬،]/g,''));if(unit==='rial'){if(v%10)return null;v/=10}return Number.isSafeInteger(v)&&v>0?v:null;}
$('readAmountRegion').onclick=async()=>{
 const img=$('imagePreview').querySelector('img');if(!img||!region||region.w<10||region.h<8){$('cropStatus').textContent='با لمس یا ماوس فقط دور عدد مبلغ کادر بکشید.';return;}
 let r={...region},run=++generation,w;const unit=$('cropUnit').value;$('readAmountRegion').disabled=true;$('readReceipt').disabled=true;$('cancelReceipt').hidden=false;$('cropOptions').replaceChildren();$('cropStatus').textContent='در حال خواندن محدوده انتخاب‌شده…';
 try{
 const creating=globalThis.Tesseract.createWorker(['fas','eng'],1,{workerBlobURL:false,langPath:new URL('./',import.meta.url).href,workerPath:new URL('./worker.min.js',import.meta.url).href,corePath:new URL('./tesseract-core-lstm.js',import.meta.url).href});
 creating.then(x=>{if(run!==generation)x.terminate().catch(()=>{})}).catch(()=>{});w=await bounded(creating,30000,'بارگذاری مدل طول کشید.');if(run!==generation)return;activeWorker=w;
 await w.setParameters({tessedit_pageseg_mode:'7',tessedit_char_whitelist:'0123456789۰۱۲۳۴۵۶۷۸۹٠١٢٣٤٥٦٧٨٩,٬،'});
 const values=new Map();
 for(const [channel,threshold] of [['gray',170],['r',170],['gray',140],['r',140]]){if(run!==generation)return;let c=numericCrop(img,r,channel,threshold);let {data}=await bounded(w.recognize(c),30000,'خواندن محدوده طول کشید.');c.width=c.height=0;const v=cropAmount(data.text,unit);if(v)values.set(v,(values.get(v)||0)+1);}
 if(run!==generation)return;
 for(const [v,count] of [...values].sort((a,b)=>b[1]-a[1])){const b=document.createElement('button');b.type='button';b.className='secondary';b.textContent=v.toLocaleString('fa-IR')+' تومان ('+count+' بار تشخیص)';b.onclick=()=>{$('receiptAmount').value=String(v);$('receiptSuggestion').hidden=false;$('receiptStatus').textContent='مبلغ انتخاب شد؛ با اصل عکس تطبیق دهید و سپس اعمال کنید.';};$('cropOptions').append(b);}
 $('cropStatus').textContent=values.size?'مبلغ صحیح را از گزینه‌ها انتخاب کنید؛ ممکن است بعضی اعداد اشتباه باشند.':'عدد قابل اعتماد خوانده نشد. کادر را دقیق‌تر انتخاب یا مبلغ را دستی وارد کنید.';
 }catch(e){if(run===generation){generation++;$('cropStatus').textContent='خطا: '+e.message;}}
 finally{if(w){if(activeWorker===w)activeWorker=null;w.terminate().catch(()=>{});}$('readAmountRegion').disabled=false;$('readReceipt').disabled=false;$('cancelReceipt').hidden=true;}
};
$('applyReceipt').onclick=()=>{
 const amount=normalize($('receiptAmount').value).replace(/[,٬،\s]/g,'');
 const date=$('receiptDate').value.trim(),title=$('receiptTitle').value.trim();
 if(amount&&(!/^\d+$/.test(amount)||!Number.isSafeInteger(Number(amount))||Number(amount)<=0)){$('receiptStatus').textContent='مبلغ پیشنهادی معتبر نیست.';return;}
 if(date&&!globalThis.validJalaliDate(date)){$('receiptStatus').textContent='تاریخ شمسی پیشنهادی معتبر نیست.';return;}
 if(amount){$('entryAmount').value=amount;$('entryAmount').dispatchEvent(new Event('input',{bubbles:true}));}
 if(date)$('entryDate').value=date;
 if(title)$('entryTitle').value=title;
 $('receiptStatus').textContent='فیلدها پر شدند؛ قبل از ذخیره حتماً بررسی کنید.';
};




