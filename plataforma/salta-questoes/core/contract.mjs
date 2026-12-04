// Versioned local domain contract. No I/O, renderer, authentication, or database.
export const SCHEMA='salta.questao.v1';
export const STIMULUS='salta.estimulo.v1';
export const RESPONSE_TYPES=Object.freeze(['multiple_choice','multiple_answers','right_wrong','true_false','discursive','short_text','numeric','blanks','matching','ordering','text_production']);
export const TYPES=Object.freeze([...RESPONSE_TYPES,'text_interpretation','items','shared_stimulus']);
export const DIFFICULTIES=Object.freeze(['facil','media','dificil','avancada']);
export const own=Object.hasOwn;
export class ContractError extends Error {
  constructor(path){super('Contrato inválido: '+path);this.name='ContractError';this.path=path;}
}
export const ensure=(ok,p)=>{if(!ok)throw new ContractError(p);};
export const plain=v=>v!==null&&typeof v==='object'&&(Object.getPrototypeOf(v)===Object.prototype||Object.getPrototypeOf(v)===null);
export function shape(o,required,optional,p){
  ensure(plain(o)&&required.every(k=>own(o,k)),p);
  ensure(Reflect.ownKeys(o).every(k=>[...required,...optional].includes(k)&&'value' in Object.getOwnPropertyDescriptor(o,k)),p+'.campos');
}
export function list(v,p,min=0,max=256){
  ensure(Array.isArray(v)&&v.length>=min&&v.length<=max&&Reflect.ownKeys(v).length===v.length+1,p);
  for(let i=0;i<v.length;i++)ensure('value' in (Object.getOwnPropertyDescriptor(v,String(i))??{}),p+'.'+i);
  return v;
}
export const validId=x=>typeof x==='string'&&/^[A-Za-z0-9][A-Za-z0-9._:-]{0,95}$/.test(x)&&!['constructor','prototype'].includes(x);
export const id=(x,p)=>ensure(validId(x),p);
const choose=(x,ops,p)=>ensure(ops.includes(x),p);
const bool=(x,p)=>ensure(typeof x==='boolean',p);
const int=(x,p,min=1,max=Number.MAX_SAFE_INTEGER)=>ensure(Number.isSafeInteger(x)&&x>=min&&x<=max,p);
const text=(x,p,max=4096)=>ensure(typeof x==='string'&&x.trim().length>0&&x.length<=max&&x===x.normalize('NFC')&&!/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f\u202a-\u202e\u2066-\u2069]/u.test(x),p);
const nullable=(x,p)=>{if(x!==null)text(x,p,512);};
const unique=(v,p)=>ensure(new Set(v).size===v.length,p+'.duplicados');
const decimal=(x,p)=>ensure(typeof x==='string'&&/^-?(?:0|[1-9]\d{0,14})(?:\.\d{1,12})?$/.test(x),p);
const sha256=(x,p)=>ensure(typeof x==='string'&&/^[a-f0-9]{64}$/.test(x),p);
const https=(x,p)=>{
  if(x===null)return; text(x,p,1500);let u;try{u=new URL(x);}catch{}
  ensure(u?.protocol==='https:'&&!u.username&&!u.password&&!u.hash,p);
};
export function freeze(v){
  if(v&&typeof v==='object'&&!Object.isFrozen(v)){for(const x of Object.values(v))freeze(x);Object.freeze(v);}
  return v;
}
function copy(v){return freeze(structuredClone(v));}
function content(nodes,p,inline=false){
  list(nodes,p,1,60).forEach((n,i)=>{
    const q=p+'.'+i;
    ensure(plain(n),q);
    if(n.kind==='text'){
      shape(n,['kind','value'],['emphasis'],q);text(n.value,q+'.value');
      if(own(n,'emphasis'))choose(n.emphasis,['plain','strong','em'],q+'.emphasis');
    }else if(n.kind==='math'){
      shape(n,['kind','syntax','value'],[],q);choose(n.syntax,['latex','plain'],q+'.syntax');text(n.value,q+'.value',1024);
    }else if(!inline&&n.kind==='image'){
      shape(n,['kind','assetId','sha256','alt'],[],q);id(n.assetId,q+'.assetId');sha256(n.sha256,q+'.sha256');text(n.alt,q+'.alt',512);
    }else if(!inline&&n.kind==='table'){
      shape(n,['kind','headers','rows'],[],q);list(n.headers,q+'.headers',1,12).forEach(x=>content(x,q+'.header',true));
      list(n.rows,q+'.rows',1,32).forEach(row=>list(row,q+'.row',n.headers.length,n.headers.length).forEach(x=>content(x,q+'.cell',true)));
    }else if(!inline&&n.kind==='graph'){
      shape(n,['kind','plot','caption','points'],[],q);choose(n.plot,['line','bar','scatter'],q+'.plot');text(n.caption,q+'.caption',512);
      list(n.points,q+'.points',1,200).forEach(x=>{list(x,q+'.point',2,2);x.forEach(y=>decimal(y,q+'.coordinate'));});
    }else ensure(false,q+'.tipo');
  });
}
function options(xs,p){
  list(xs,p,2,32).forEach(x=>{
    shape(x,['id','body'],['fixed'],p);id(x.id,p+'.id');content(x.body,p+'.body');
    if(own(x,'fixed'))bool(x.fixed,p+'.fixed');
  });unique(xs.map(x=>x.id),p);
}
function accepted(xs,p){
  list(xs,p,1,24).forEach(x=>text(x,p,512));unique(xs,p);
}
function response(a,p){
  ensure(plain(a),p);choose(a.kind,RESPONSE_TYPES,p+'.kind');
  switch(a.kind){
    case 'multiple_choice': case 'multiple_answers': case 'ordering': {
      shape(a,['kind','options','correct'],[],p);options(a.options,p+'.options');
      const len=a.options.length, single=a.kind==='multiple_choice', order=a.kind==='ordering';
      list(a.correct,p+'.correct',order?len:1,single?1:len);
      unique(a.correct,p+'.correct');ensure(a.correct.every(x=>a.options.some(o=>o.id===x)),p+'.correct.refs');break;
    }
    case 'right_wrong': case 'true_false':
      shape(a,['kind','answer'],[],p);bool(a.answer,p+'.answer');break;
    case 'discursive': case 'text_production':
      shape(a,['kind','expected','criteria','space'],[],p);
      if(a.expected!==null)content(a.expected,p+'.expected');
      list(a.criteria,p+'.criteria',0,32).forEach(x=>text(x,p+'.criteria',1024));
      ensure(a.expected!==null||a.criteria.length>0,p+'.criteria');
      shape(a.space,['kind','amount'],[],p+'.space');choose(a.space.kind,['lines','box','open'],p+'.space.kind');
      if(a.space.kind==='open')ensure(a.space.amount===null,p+'.space.amount');else int(a.space.amount,p+'.space.amount',1,100);
      break;
    case 'short_text':
      shape(a,['kind','accepted'],[],p);accepted(a.accepted,p+'.accepted');break;
    case 'numeric':
      shape(a,['kind','value','tolerance','unit'],[],p);
      decimal(a.value,p+'.value');decimal(a.tolerance,p+'.tolerance');ensure(!a.tolerance.startsWith('-'),p+'.tolerance');nullable(a.unit,p+'.unit');break;
    case 'blanks':
      shape(a,['kind','fields'],[],p);list(a.fields,p+'.fields',1,24).forEach(x=>{
        shape(x,['id','label','accepted'],[],p);id(x.id,p+'.id');text(x.label,p+'.label',240);accepted(x.accepted,p+'.accepted');
      });unique(a.fields.map(x=>x.id),p+'.fields');break;
    case 'matching': {
      shape(a,['kind','left','right','pairs'],[],p);options(a.left,p+'.left');options(a.right,p+'.right');
      list(a.pairs,p+'.pairs',a.left.length,a.left.length).forEach(x=>{
        list(x,p+'.pair',2,2);ensure(a.left.some(y=>y.id===x[0])&&a.right.some(y=>y.id===x[1]),p+'.pair.ref');
      });unique(a.pairs.map(x=>x[0]),p+'.pairs');break;
    }
  }
}
function rights(o,p){
  shape(o,['status','license','evidence','attribution','reproduction','adaptation'],[],p);
  choose(o.status,['pending','verified','restricted'],p+'.status');nullable(o.license,p+'.license');nullable(o.attribution,p+'.attribution');https(o.evidence,p+'.evidence');
  bool(o.reproduction,p+'.reproduction');bool(o.adaptation,p+'.adaptation');
  if(o.status==='verified')ensure(o.license&&o.evidence&&o.attribution,p+'.evidence');
  else ensure(!o.reproduction&&!o.adaptation,p+'.unverified-rights');
}
function sources(xs,p){
  list(xs,p,0,30).forEach(o=>{
    shape(o,['id','institution','exam','year','booklet','originalItem','page','url','author','adapted','rights'],[],p);
    id(o.id,p+'.id');for(const k of ['institution','exam','booklet','originalItem','author'])nullable(o[k],p+'.'+k);
    if(o.year!==null)int(o.year,p+'.year',1000,9999);
    if(o.page!==null)int(o.page,p+'.page',1,100000);
    https(o.url,p+'.url');bool(o.adapted,p+'.adapted');rights(o.rights,p+'.rights');
  });unique(xs.map(x=>x.id),p);
}
function asset(o,p){
  shape(o,['id','sha256','rights','print','adapted'],[],p);id(o.id,p+'.id');sha256(o.sha256,p+'.sha256');
  rights(o.rights,p+'.rights');choose(o.print,['grayscale','pending'],p+'.print');bool(o.adapted,p+'.adapted');
}
export const availableRights=(source)=>source.rights.status==='verified'&&source.rights.reproduction&&(!source.adapted||source.rights.adaptation);
function media(v,refs=[]){
  if(!v||typeof v!=='object')return refs;
  if(v.kind==='image')refs.push(v);else for(const x of Object.values(v))media(x,refs);
  return refs;
}
function assertMedia(v,assets,p){ensure(media(v).every(x=>assets.some(a=>a.id===x.assetId&&a.sha256===x.sha256)),p+'.assets.references');}
const dimensions=['stage','schoolYear','mode','unit','topic','subtopic'];
function classifications(xs,p){
  list(xs,p,0,64).forEach(o=>{
    shape(o,[...dimensions,'curriculum','tags'],[],p);
    for(const k of dimensions)if(o[k]!==null)id(o[k],p+'.'+k);
    list(o.tags,p+'.tags',0,50).forEach(x=>id(x,p+'.tags'));unique(o.tags,p+'.tags');
    list(o.curriculum,p+'.curriculum',0,50).forEach(x=>{
      shape(x,['system','code','matrix','revision','evidence','status'],[],p);
      choose(x.system,['bncc','descriptor'],p+'.system');id(x.code,p+'.code');
      nullable(x.matrix,p+'.matrix');nullable(x.revision,p+'.revision');https(x.evidence,p+'.evidence');
      choose(x.status,['pending','verified'],p+'.status');
      if(x.status==='verified')ensure(x.matrix&&x.revision&&x.evidence,p+'.curriculum.evidence');
    });
    unique(o.curriculum.map(x=>JSON.stringify([x.system,x.code,x.matrix,x.revision])),p+'.curriculum');
  });
}
function ref(o,p){shape(o,['id','revision'],[],p);id(o.id,p+'.id');int(o.revision,p+'.revision');}
function body(o,p,child=false){
  shape(o,child?['id','stem','response']:['stem'],child?['interpretation','stimulus']:['response','interpretation','stimulus','children'],p);
  if(child)id(o.id,p+'.id');content(o.stem,p+'.stem');
  if(own(o,'interpretation'))content(o.interpretation,p+'.interpretation');
  if(own(o,'stimulus'))ref(o.stimulus,p+'.stimulus');
  if(own(o,'children')){
    ensure(!own(o,'response'),p+'.children');
    list(o.children,p+'.children',1,32).forEach((x,i)=>body(x,p+'.children.'+i,true));
    unique(o.children.map(x=>x.id),p+'.children');
  }else response(o.response,p+'.response');
}
export function validateQuestion(raw){
  const p='questão',o=raw;
  shape(o,['schema','id','revision','scope','assessmentId','state','discipline','difficulty','title','content','resolution','sources','assets','classifications','issues'],[],p);
  ensure(o.schema===SCHEMA,p+'.schema');id(o.id,p+'.id');int(o.revision,p+'.revision');id(o.discipline,p+'.discipline');nullable(o.title,p+'.title');
  choose(o.scope,['official','assessment'],p+'.scope');choose(o.state,['draft','review','published','archived'],p+'.state');
  if(o.scope==='official')ensure(o.assessmentId===null,p+'.assessmentId');
  else{id(o.assessmentId,p+'.assessmentId');ensure(o.state==='draft',p+'.private-state');}
  if(o.difficulty!==null)choose(o.difficulty,DIFFICULTIES,p+'.difficulty');
  body(o.content,p+'.content');if(o.resolution!==null)content(o.resolution,p+'.resolution');
  sources(o.sources,p+'.sources');list(o.assets,p+'.assets',0,100).forEach(x=>asset(x,p+'.assets'));unique(o.assets.map(x=>x.id),p+'.assets');
  assertMedia([o.content,o.resolution],o.assets,p);
  classifications(o.classifications,p+'.classifications');
  list(o.issues,p+'.issues',0,60).forEach(x=>{
    shape(x,['code','severity','detail'],[],p);id(x.code,p+'.code');choose(x.severity,['critical','warning'],p+'.severity');text(x.detail,p+'.detail',1024);
  });
  return copy(o);
}
export function validateStimulus(o){
  const p='estímulo';shape(o,['schema','id','revision','body','sources','assets'],[],p);
  ensure(o.schema===STIMULUS,p+'.schema');id(o.id,p+'.id');int(o.revision,p+'.revision');
  content(o.body,p+'.body');sources(o.sources,p+'.sources');
  list(o.assets,p+'.assets',0,100).forEach(x=>asset(x,p+'.assets'));unique(o.assets.map(x=>x.id),p+'.assets');assertMedia(o.body,o.assets,p);
  return copy(o);
}
export const stimulusRefs=q=>[q.content.stimulus,...(q.content.children??[]).map(x=>x.stimulus)].filter(Boolean);
export function typesOf(raw){
  const {content:c}=validateQuestion(raw);
  const out=new Set(c.children?c.children.map(x=>x.response.kind):[c.response.kind]);
  if(c.interpretation||c.children?.some(x=>x.interpretation))out.add('text_interpretation');
  if(c.children)out.add('items');
  if(c.stimulus||c.children?.some(x=>x.stimulus))out.add('shared_stimulus');
  return freeze([...out]);
}
export function stimulusReady(s,{allowOriginal=false}={}){
  return (allowOriginal||s.sources.length>0)&&s.sources.every(availableRights)&&s.assets.every(a=>a.print==='grayscale'&&availableRights(a));
}
export function publicationBlocks(raw,{stimuli=[]}={}){
  const o=validateQuestion(raw),out=[];
  if(o.scope!=='official')out.push('assessment_only');
  if(o.discipline!=='matematica')out.push('initial_catalog_math_only');
  if(o.issues.some(x=>x.severity==='critical'))out.push('critical_review');
  if(o.resolution===null)out.push('missing_resolution');
  if(!o.classifications.some(x=>x.topic!==null))out.push('missing_topic');
  if(!o.sources.length||!o.sources.every(availableRights))out.push('source_rights');
  if(!o.assets.every(a=>a.print==='grayscale'&&availableRights(a)))out.push('asset_rights_or_print');
  const valid=list(stimuli,'estímulos',0,512).map(validateStimulus);
  if(stimulusRefs(o).some(r=>{
    const found=valid.filter(s=>r.id===s.id&&r.revision===s.revision);
    return found.length!==1||!stimulusReady(found[0]);
  }))out.push('stimulus_unavailable_or_unlicensed');
  return freeze(out);
}
