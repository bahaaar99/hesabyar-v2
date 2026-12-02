/* Offline XLSX reader. Reads workbook relationships, shared strings and worksheet cells. */
async function readExcelHistory(file) {
  const bytes = new Uint8Array(await file.arrayBuffer()), dv = new DataView(bytes.buffer);
  const u16 = p => dv.getUint16(p,true), u32 = p => dv.getUint32(p,true);
  let end = bytes.length-22;
  while(end>=Math.max(0,bytes.length-65557) && u32(end)!==0x06054b50) end--;
  if(end<0 || u32(end)!==0x06054b50) throw Error('فایل Excel معتبر نیست؛ فایل را با فرمت xlsx ذخیره کن.');
  const count=u16(end+10), entries=new Map(), decoder=new TextDecoder();
  let p=u32(end+16), total=0;
  for(let i=0;i<count;i++){
    if(u32(p)!==0x02014b50) throw Error('ساختار فایل Excel معتبر نیست');
    const flags=u16(p+8), method=u16(p+10), size=u32(p+20), usize=u32(p+24), n=u16(p+28), extra=u16(p+30), comment=u16(p+32), off=u32(p+42);
    const name=decoder.decode(bytes.subarray(p+46,p+46+n)); p+=46+n+extra+comment;
    if(!name.endsWith('.xml')&&!name.endsWith('.rels'))continue;
    if(flags&1)throw Error('فایل رمزگذاری شده قابل خواندن نیست');
    total+=usize;if(total>64*1024*1024)throw Error('حجم محتوای Excel بیش از حد مجاز است');
    entries.set(name,{method,size,usize,off});
  }
  async function xml(path,optional=false){
    const e=entries.get(path);if(!e){if(optional)return null;throw Error('بخش لازم در Excel یافت نشد: '+path)}
    if(u32(e.off)!==0x04034b50)throw Error('ساختار فایل Excel معتبر نیست');
    const start=e.off+30+u16(e.off+26)+u16(e.off+28);
    let data=bytes.subarray(start,start+e.size);
    if(e.method===8){
      if(typeof DecompressionStream==='undefined')throw Error('مرورگر را به‌روز کن یا فایل CSV وارد کن');
      const reader=new Blob([data]).stream().pipeThrough(new DecompressionStream('deflate-raw')).getReader();
      const chunks=[];let len=0;while(true){const {done,value}=await reader.read();if(done)break;len+=value.length;if(len>e.usize||len>64*1024*1024){await reader.cancel();throw Error('حجم Excel نامعتبر است')}chunks.push(value)}
      data=new Uint8Array(len);let o=0;for(const c of chunks){data.set(c,o);o+=c.length}
    }else if(e.method!==0)throw Error('فشرده‌سازی فایل Excel پشتیبانی نمی‌شود');
    if(data.length!==e.usize)throw Error('فایل ناقص است');
    const doc=new DOMParser().parseFromString(decoder.decode(data),'application/xml');
    if(doc.querySelector('parsererror'))throw Error('محتوای Excel نامعتبر است');return doc;
  }
  const tags=(el,name)=>Array.from(el?.getElementsByTagNameNS('*',name)||[]);
  const wb=await xml('xl/workbook.xml'), rel=await xml('xl/_rels/workbook.xml.rels');
  const shared=tags(await xml('xl/sharedStrings.xml',true),'si').map(si=>tags(si,'t').map(t=>t.textContent).join(''));
  const date1904=['1','true'].includes(tags(wb,'workbookPr')[0]?.getAttribute('date1904'));
  const relations=new Map(tags(rel,'Relationship').filter(r=>r.getAttribute('TargetMode')!=='External').map(r=>[r.getAttribute('Id'),r.getAttribute('Target')]));
  const allRows=[], warnings=[];
  for(const sheet of tags(wb,'sheet')){
    const name=sheet.getAttribute('name');if(/^(خلاصه|موارد نیازمند بررسی|مانده|summary|balance)/i.test(name.trim())){warnings.push('شیت «'+name+'» برای جلوگیری از ثبت خلاصه کنار گذاشته شد.');continue}const id=sheet.getAttributeNS('http://schemas.openxmlformats.org/officeDocument/2006/relationships','id')||sheet.getAttribute('r:id');
    const target=relations.get(id);if(!target)continue;
    const path=target.startsWith('/')?target.slice(1):'xl/'+target.replace(/^\.\//,'');
    const doc=await xml(path), rows=[];
    for(const row of tags(doc,'row')){
      const cells=[];for(const c of tags(row,'c')){
        const ref=c.getAttribute('r')||'', letters=ref.match(/^[A-Z]+/)?.[0];if(!letters)continue;
        let col=0;for(const ch of letters)col=col*26+ch.charCodeAt(0)-64;col--;if(col>255)continue;
        const type=c.getAttribute('t'), v=tags(c,'v')[0]?.textContent||'';
        cells[col]=type==='s'?shared[Number(v)]||'':type==='inlineStr'?tags(c,'t').map(t=>t.textContent).join(''):type==='e'?'':v;
      }
      rows.push({num:row.getAttribute('r'),cells});
      if(rows.length>10000)throw Error('حداکثر ۱۰ هزار ردیف در هر شیت');
    }
    const aliases={date:['تاریخ','تاریخ شمسی','تاریخ میلادی','date','تاریختراکنش'],type:['نوع','نوعتراکنش','type'],title:['عنوان','شرح','شرحکالا','شرحهزینه','شرحعملیات','description','title','نامکالا','شرحپرداخت','نام واریزکننده'],amount:['مبلغ','مبلغتومان','مبلغکل','amount','value','جمعمبلغ','مبلغپرداختی'],expense:['هزینه','خروجی','خرج','بدهکار','مبلغ هزینه','هزینهتومان','مبلغ هزینه'],income:['واریز','واریزی','دریافتی','درآمد','بستانکار','واریزیتومان','مبلغ واریزی'],member:['عضو','نام','نامواریزکننده','پرداختکننده','member','payer','شخص'],category:['دسته','دستهبندی','category'],note:['توضیح','توضیحات','فروشگاه / توضیحات','note']};
    let columns=null, recognized=false;
    for(const {num,cells} of rows){
      const heads=Array.from(cells,v=>normalizedHead(v));
      const candidate=Object.fromEntries(Object.entries(aliases).map(([k,a])=>[k,heads.findIndex(v=>a.some(x=>normalizedHead(x)===v))]));
      if(candidate.title>=0&&candidate.date>=0&&(candidate.amount>=0||candidate.expense>=0||candidate.income>=0)){columns=candidate;recognized=true;continue}
      if(!columns)continue;
      const get=k=>String(cells[columns[k]]??'').trim(), title=get('title');
      if(!cells.some(v=>String(v??'').trim()))continue;
      if(/^(?:جمع(?:\s|‌)*(?:کل|هزینه|واریز|دریافتی|ماه|مبلغ|پرداخت)?|مانده|خلاصه|مجموع|total|subtotal|balance)(?:$|\s|‌|:)/i.test(title)){warnings.push(name+' / ردیف '+num+': خلاصه یا جمع کنار گذاشته شد');continue}
      let date=get('date');
      if(/^\d{4,6}(\.0+)?$/.test(date)){
        const n=Number(date);if(n>=1&&n<=110000&&!(n>=1300&&n<=1499)&&(date1904||n!==60)){const base=date1904?Date.UTC(1904,0,1):Date.UTC(1899,11,n<60?31:30);date=new Date(base+n*86400000).toISOString().slice(0,10)}
      }
      const common={row:name+' / '+num,date,title,member:get('member'),category:get('category'),note:get('note')};
      if(columns.expense>=0||columns.income>=0){
        for(const k of ['expense','income']){const amount=get(k);if(amount&&Number(faDigitsToEnglish(amount).replace(/[,٬\s]/g,''))!==0)allRows.push({...common,type:k,amount})}
      }else{
        let type=get('type');if(!type){if(/هزینه|خرج|expense/i.test(name))type='expense';else if(/واریز|دریافت|income/i.test(name))type='income'}
        allRows.push({...common,type,amount:get('amount')});
      }
      if(allRows.length>10000)throw Error('حداکثر ۱۰ هزار تراکنش در هر فایل');
    }
    if(!recognized)warnings.push('شیت «'+name+'»: ستون‌های شرح و مبلغ پیدا نشد.');
  }
  if(!allRows.length)throw Error('هیچ ردیف تراکنشی پیدا نشد. از قالب نمونه اکسل استفاده کن. '+warnings.join('؛ '));
  return {raw:allRows,warnings};
}
