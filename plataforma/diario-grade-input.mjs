// D-03 — manual entry only; no academic formula or import transformation.
export const validPrecision=p=>Number.isInteger(p)&&p>=0&&p<=2;
const invalid=()=>({ok:false});
// Expand the canonical number representation without rounding. API scores/maxima
// are numbers; a finite numeric value's shortest decimal is the available contract.
export function decimalText(value){
 if(typeof value==='number'&&!Number.isFinite(value))return null;
 const m=/^(\d+)(?:\.(\d+))?(?:e([+-]?\d+))?$/i.exec(String(value));
 if(!m)return null;
 const exp=Number(m[3]||0),digits=m[1]+(m[2]||''),point=m[1].length+exp;
 if(!Number.isSafeInteger(exp)||Math.abs(exp)>324)return null;
 let whole,frac;
 if(point<=0){whole='0';frac='0'.repeat(-point)+digits;}
 else if(point>=digits.length){whole=digits+'0'.repeat(point-digits.length);frac='';}
 else{whole=digits.slice(0,point);frac=digits.slice(point);}
 whole=whole.replace(/^0+(?=\d)/,'');frac=frac.replace(/0+$/,'');
 return whole+(frac?'.'+frac:'');
}
export function configuration(p,max){
 if(!validPrecision(p)||typeof max!=='number'||!Number.isFinite(max)||max<=0||max>100)return null;
 const text=decimalText(max);if(text===null)return null;
 const [whole,frac='']=text.split('.');
 // Floor of exact decimal ceiling in the chosen units, never rounding a grade.
 return {p,limit:BigInt(whole)*10n**BigInt(p)+BigInt(frac.slice(0,p).padEnd(p,'0')||'0')};
}
function formatted(n,p){const raw=String(n).padStart(p+1,'0');return p?raw.slice(0,-p)+','+raw.slice(-p):raw;}
function result(n,p){const text=formatted(n,p);return {ok:true,text,digits:String(n),score:Number(text.replace(',','.'))};}
const empty=()=>({ok:true,text:'',digits:'',score:null});
export function manual(digits,p,max){
 const c=configuration(p,max);if(!c||typeof digits!=='string'||digits.length>32||!/^[0-9]*$/.test(digits))return invalid();
 if(digits==='')return empty();const n=BigInt(digits);return n<=c.limit?result(n,p):invalid();
}
export function external(text,p,max){
 const c=configuration(p,max);if(!c||typeof text!=='string'||text.length>340)return invalid();
 if(text==='')return empty();
 const m=/^(\d+)(?:[,.](\d+))?$/.exec(text);
 if(!m||m[1].length>32||(m[2]||'').length>p)return invalid();
 const n=BigInt(m[1])*10n**BigInt(p)+BigInt((m[2]||'').padEnd(p,'0')||'0');
 return n<=c.limit?result(n,p):invalid();
}
export function legacy(score,p,max){
 if(score===null||score===undefined)return {...empty(),legacy:false};
 const raw=decimalText(score);
 // Never round legacy values. Negative/nonfinite are not expected from API;
 // retain their literal representation too, without interpreting them.
 const text=(raw??String(score)).replace('.',',');
 const checked=external(text,p,max);
 return checked.ok?{...checked,legacy:false}:{text,digits:null,score,legacy:true};
}
export const contextKey=(classId,period,itemId)=>[classId,period,itemId].join(':');
export function receiptOk(r){return r?.ok===true&&r.saved===1;}
export function edit(text,start,end,operation,data,p,max){
 const old=external(text,p,max),whole=start===0&&end===text.length;
 const reject=()=>({ok:false,text,start,end});
 if(!configuration(p,max)||!Number.isInteger(start)||!Number.isInteger(end)||start<0||end<start||end>text.length)return reject();
 if(operation==='paste'||operation==='external'){
  // Conventional full-cell values only, even for integer strings.
  const next=external(data,p,max);return next.ok?{...next,start:next.text.length,end:next.text.length}:reject();
 }
 if(!old.ok&&!whole)return reject();
 if(operation==='insert'&&!/^[0-9]+$/.test(data??''))return reject();
 if(!['insert','backspace','delete'].includes(operation))return reject();
 const before=text.slice(0,start).replace(/,/g,'').length,after=text.slice(0,end).replace(/,/g,'').length;
 const raw=whole?'':text.replace(/,/g,'');let a=whole?0:before,b=whole?0:after;
 if(operation==='backspace'&&a===b&&!whole)a=Math.max(0,a-1);
 if(operation==='delete'&&a===b&&!whole)b=Math.min(raw.length,b+1);
 const addition=operation==='insert'?data:'';
 const next=manual(raw.slice(0,a)+addition+raw.slice(b),p,max);if(!next.ok)return reject();
 const right=raw.length-b;
 let cursor=next.text.length,seen=0;
 while(cursor>0&&seen<right){cursor--;if(next.text[cursor]!==',')seen++;}
 return {...next,start:cursor,end:cursor};
}
// The independent final check never interprets a digit string using a mask.
export function commit(text,original,p,max){
 const next=external(text,p,max);
 if(!next.ok)return {ok:false,changed:false};
 return {...next,changed:next.score!==(original??null)};
}
