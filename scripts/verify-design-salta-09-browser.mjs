import {chromium,webkit} from 'playwright';
import {inflateSync} from 'node:zlib';
import {readFileSync,writeFileSync,mkdirSync,statSync,realpathSync} from 'node:fs';import {resolve,extname,relative,sep} from 'node:path';import {createRequire} from 'node:module';import {createHash} from 'node:crypto';import {execFileSync} from 'node:child_process';import assert from 'node:assert/strict';
import {CASES,modelFor} from '../corretor/v2/scan-safe/validation/optical-corpus.mjs';
const out='design-salta-09-evidence';mkdirSync(out,{recursive:true});const roots={before:resolve(process.env.SALTA_BASE_DIR),after:process.cwd()},mime={'.html':'text/html','.css':'text/css','.mjs':'text/javascript','.js':'text/javascript','.svg':'image/svg+xml','.png':'image/png','.woff2':'font/woff2','.json':'application/json'};
const axe=readFileSync(createRequire(import.meta.url).resolve('axe-core/axe.min.js'),'utf8'),sha=x=>createHash('sha256').update(x).digest('hex');
// Serve only archived/versioned files from the exact E1 baseline and candidate.
const tracked=ref=>new Set(execFileSync('git',['ls-tree','-r','--name-only','-z',ref],{encoding:'utf8'}).split('\0').filter(Boolean));
const allowed={before:tracked('92c812cf0ee5b1836674da80e12e05ab1253c818'),after:tracked('HEAD')};
const canonicalRoots=Object.fromEntries(Object.entries(roots).map(([v,root])=>[v,realpathSync(root)]));
const staticResponse=(u,method)=>{
 if(method!=='GET'&&method!=='HEAD')throw Error('unexpected static method '+method);
 const [,v,...parts]=decodeURIComponent(u.pathname).split('/');
 if(!Object.hasOwn(canonicalRoots,v))return {status:404,body:'not found'};
 if(parts.some(p=>p==='..'||p==='.'||p.includes('\\')||p.includes('\0')))throw Error('invalid static path');
 const root=canonicalRoots[v];let p=resolve(root,parts.join('/'));
 if(p!==root&&!p.startsWith(root+sep))throw Error('static path outside variant root');
 try{if(statSync(p).isDirectory())p=resolve(p,'index.html');}catch(e){if(e.code==='ENOENT'||e.code==='ENOTDIR')return {status:404,body:'not found'};throw e;}
 const name=relative(root,p).split(sep).join('/');
 if(!allowed[v].has(name))return {status:404,body:'not found'};
 const real=realpathSync(p);
 if(!real.startsWith(root+sep)||real!==p||!statSync(real).isFile())throw Error('invalid static file '+name);
 const body=readFileSync(real);
 return {status:200,contentType:mime[extname(real)]||'application/octet-stream',...(method==='HEAD'?{headers:{'content-length':String(body.length)},body:''}:{body})};
};
// A reserved synthetic HTTPS origin reproduces production-mode initialization.
// localhost deliberately activates the legacy assessment-bank homologation flow.
const origin='https://salta-e1.test';
const report={head:execFileSync('git',['rev-parse','HEAD'],{encoding:'utf8'}).trim(),synthetic:true,productionRequests:0,blockedExternalRequests:0,cases:[],comparisons:[],failures:[],limitations:['No real login, student data or physical camera. Existing OMR workflow independently tests 100 Chromium cycles and complete WebKit. Camera geometry snapshots use test-only presentation states; no fake capture or grade accepted as optical success.','Library empty/no-grants fixture; persistence/authorized selection covered by existing embedded library workflow. Existing batch/economy/mobile PDF workflows retained.','WebKit cannot generate page.pdf; print style and exported native PDF are compared. Axe inconclusives and unchanged pre-existing findings are reported, not full WCAG certification.']};
const sizes=[[320,568],[390,844],[768,1024],[1280,800],[1440,900],[1920,1080]].flatMap(([w,h])=>[[w,h],[h,w]]);const model=modelFor(CASES.find(c=>c.id==='moderate-A'));
const props=['display','position','boxSizing','width','height','minWidth','minHeight','maxWidth','maxHeight','aspectRatio','objectFit','objectPosition','transform','left','right','top','bottom','padding','borderWidth','borderRadius','fontFamily','fontSize','fontWeight','lineHeight','letterSpacing','color','backgroundColor','backgroundImage','boxShadow','zIndex','pointerEvents','visibility','overflow','opacity','stroke','fill'];
// Keep every original raw bounding rectangle and computed style. ClientRects
// distinguish nonexistent CSS boxes from real boxes whose area happens to be zero.
const geometry=async p=>p.evaluate(properties=>{const stage=document.querySelector('#cameraStage'),sr=stage.getBoundingClientRect();const els=[stage,...stage.querySelectorAll('*')];const relativeRect=r=>[r.x-sr.x,r.y-sr.y,r.width,r.height].map(x=>Math.round(x*1000)/1000);return els.map(e=>{const cs=getComputedStyle(e),r=e.getBoundingClientRect(),clientRects=Array.from(e.getClientRects(),relativeRect);return {id:e.id||e.tagName,hidden:e.hidden??null,rect:relativeRect(r),rawRect:[r.x,r.y,r.width,r.height],clientRects,styles:Object.fromEntries(properties.map(k=>[k,cs[k]]))}})},props);
const comparableGeometry=rows=>rows.map(({rawRect,rect,clientRects,...state})=>({...state,clientRects,rect:clientRects.length?rect:[null,null,rect[2],rect[3]]}));
// Counterexamples: absent-box origin is undefined, but zero-size real boxes,
// visibility, hidden/display, dimensions and every original style remain exact.
const geometryCounterexamples=()=>{
 const row={id:'test',hidden:false,rect:[1,2,0,0],rawRect:[1,2,0,0],clientRects:[],styles:{display:'none',visibility:'visible',color:'rgb(0, 0, 0)'}};
 const compare=(a,b)=>assert.deepEqual(comparableGeometry([a]),comparableGeometry([b]));
 compare(row,{...row,rect:[8,9,0,0],rawRect:[8,9,0,0]});
 for(const other of [{...row,hidden:true},{...row,styles:{...row.styles,visibility:'hidden'}},{...row,styles:{...row.styles,display:'block'}},{...row,styles:{...row.styles,color:'red'}},{...row,rect:[1,2,1,0]},{...row,clientRects:[[1,2,0,0]]}])assert.throws(()=>compare(row,other));
 const zero={...row,clientRects:[[1,2,0,0]]};assert.throws(()=>compare(zero,{...zero,rect:[1,3,0,0],clientRects:[[1,3,0,0]]}));
 const visible={...row,rect:[1,2,30,40],clientRects:[[1,2,30,40]],styles:{...row.styles,display:'block'}};
 for(const changed of [[2,2,30,40],[1,2,31,40],[1,2,30,41]])assert.throws(()=>compare(visible,{...visible,rect:changed,clientRects:[changed]}));
 return 11;
};
report.geometryCounterexamples=geometryCounterexamples();
const fixturePresentation=async(p,state)=>{await p.evaluate(s=>{const stage=document.querySelector('#cameraStage'),v=document.querySelector('#video'),c=document.querySelector('#cameraPreview'),grade=document.querySelector('#cameraGrade');stage.hidden=false;stage.classList.toggle('canvas-preview',s==='canvas');c.hidden=s!=='canvas';c.width=1000;c.height=1500;const ctx=c.getContext('2d');ctx.fillStyle='#253343';ctx.fillRect(0,0,1000,1500);ctx.fillStyle='white';ctx.fillRect(120,100,760,1075);grade.hidden=false;document.querySelector('#cameraGradeValue').textContent='1,00';document.querySelector('#cameraStableStatus').hidden=false;},state);return geometry(p)};
const fileHash=f=>sha(readFileSync(f));
// E1-AUD-03. Closed register transcribed from the 22 individual visual decisions.
// No automatic update; a changed identity/hash/map/runtime requires new review.
const reviewedRegistry={
 "version": "AUD-V01-COMP/v1",
 "approval": "https://github.com/d4nny3l/portal-do-aluno/pull/166#issuecomment-7291673294",
 "referenceHead": "3d4ba4cf8968103306bc7488e7bf39c25254b459",
 "artifact": 15411727213,
 "artifactSha256": "9c3ee9f18e8adc25790f9e6e09ce0e58d9c38997545d5c3235b630765369125a",
 "playwright": "1.65.1",
 "chromium": "159.0.8154.6",
 "build": "1255",
 "rows": [
  {
   "id": "R01",
   "engine": "chromium",
   "width": 320,
   "height": 568,
   "state": "native",
   "type": "common",
   "variants": [
    "before",
    "after"
   ],
   "dimensions": [
    [
     254,
     150
    ],
    [
     254,
     150
    ]
   ],
   "differentPixels": 116,
   "maxDelta": 1,
   "bbox": [
    100,
    122,
    154,
    125
   ],
   "files": [
    "chromium-320x568-before-native-common.png",
    "chromium-320x568-after-native-common.png"
   ],
   "rgbaHashes": [
    "ad1179178cd769394b8f7d587252a603e8ace05045d413f76eb3f9a3234ff6ed",
    "eeaa7b1972dd1647047eca14411f1843b363763df03bf8ad5529fc9fc416a2c1"
   ],
   "map": "chromium-320x568-native-pair-diff-common.ppm",
   "mapHash": "cc28d0d56f18f276067274c5a2da0614cd596abea1e2d28508e2bf6af01d5016",
   "decision": "APTO CLASSIFICADO (C)"
  },
  {
   "id": "R02",
   "engine": "chromium",
   "width": 320,
   "height": 568,
   "state": "canvas",
   "type": "common",
   "variants": [
    "before",
    "after"
   ],
   "dimensions": [
    [
     254,
     381
    ],
    [
     254,
     381
    ]
   ],
   "differentPixels": 116,
   "maxDelta": 1,
   "bbox": [
    100,
    353,
    154,
    356
   ],
   "files": [
    "chromium-320x568-before-canvas-common.png",
    "chromium-320x568-after-canvas-common.png"
   ],
   "rgbaHashes": [
    "21969dff8a4f7cf2dd494666b2a5d2700b45256dc60ae0f7486a87c71cc0b45d",
    "0fedc84ea0ddfc12bdc335121dbb81093383933b7effb587861e31bf2b12c9df"
   ],
   "map": "chromium-320x568-canvas-pair-diff-common.ppm",
   "mapHash": "6447942e8c0accb740f37033c3e08564d5114d07e7aaf5ddb60c7556eceeb6ca",
   "decision": "APTO CLASSIFICADO (C)"
  },
  {
   "id": "R03",
   "engine": "chromium",
   "width": 568,
   "height": 320,
   "state": "native",
   "type": "common",
   "variants": [
    "before",
    "after"
   ],
   "dimensions": [
    [
     502,
     150
    ],
    [
     502,
     150
    ]
   ],
   "differentPixels": 116,
   "maxDelta": 1,
   "bbox": [
    224,
    122,
    278,
    125
   ],
   "files": [
    "chromium-568x320-before-native-common.png",
    "chromium-568x320-after-native-common.png"
   ],
   "rgbaHashes": [
    "2e1b477b144a8b86c56deabd7257b7bdf94c9eb5c857520cdb88ebe88a582ce4",
    "8fab47c0a2df283e4eb4d0cc0dc82c9736ee3df9bbd51098ae99dab9544a2b19"
   ],
   "map": "chromium-568x320-native-pair-diff-common.ppm",
   "mapHash": "70043cdacb38d4c83249e31011f25b6feba67b1b8827bd10a6f7fd37023e8a08",
   "decision": "APTO CLASSIFICADO (C)"
  },
  {
   "id": "R04",
   "engine": "chromium",
   "width": 568,
   "height": 320,
   "state": "canvas",
   "type": "common",
   "variants": [
    "before",
    "after"
   ],
   "dimensions": [
    [
     502,
     753
    ],
    [
     502,
     753
    ]
   ],
   "differentPixels": 116,
   "maxDelta": 1,
   "bbox": [
    224,
    725,
    278,
    728
   ],
   "files": [
    "chromium-568x320-before-canvas-common.png",
    "chromium-568x320-after-canvas-common.png"
   ],
   "rgbaHashes": [
    "cdeea979a00ed9364e939de48a866273aa2ed77e264bb0dda56a159f08f168ff",
    "e2ed5d26ef0a3f3a700c95217ec169a7ecaf0eb7e3afb45d34824cb744bd69ae"
   ],
   "map": "chromium-568x320-canvas-pair-diff-common.ppm",
   "mapHash": "4eb7120ba46922b91068fed8418e109609c44e73ae5d607fce7f0150980b814c",
   "decision": "APTO CLASSIFICADO (C)"
  },
  {
   "id": "R05",
   "engine": "chromium",
   "width": 768,
   "height": 1024,
   "state": "native",
   "type": "common",
   "variants": [
    "before",
    "after"
   ],
   "dimensions": [
    [
     410,
     150
    ],
    [
     410,
     150
    ]
   ],
   "differentPixels": 116,
   "maxDelta": 1,
   "bbox": [
    178,
    122,
    232,
    125
   ],
   "files": [
    "chromium-768x1024-before-native-common.png",
    "chromium-768x1024-after-native-common.png"
   ],
   "rgbaHashes": [
    "f1bbef6d4d7042944cc4a2020383004c23c15aa9ca437197d1586b26b7d57ab1",
    "c8a6258d27e1fd7e52eb2611f69ad960de86e842b4ac84d50820113e50175525"
   ],
   "map": "chromium-768x1024-native-pair-diff-common.ppm",
   "mapHash": "dfd923b90b063d50c6164b21a99238a8aeb9676107a8f8c58ad7555527c4fc83",
   "decision": "APTO CLASSIFICADO (C)"
  },
  {
   "id": "R06",
   "engine": "chromium",
   "width": 768,
   "height": 1024,
   "state": "canvas",
   "type": "common",
   "variants": [
    "before",
    "after"
   ],
   "dimensions": [
    [
     410,
     615
    ],
    [
     410,
     615
    ]
   ],
   "differentPixels": 116,
   "maxDelta": 1,
   "bbox": [
    178,
    587,
    232,
    590
   ],
   "files": [
    "chromium-768x1024-before-canvas-common.png",
    "chromium-768x1024-after-canvas-common.png"
   ],
   "rgbaHashes": [
    "490f45ee883849a4fc3b0b1741961141905d9b28f0000929ab6edd5154b39025",
    "81ac1525e0198d2f00fa338a1404bb98b919e6089b9280ef27339fb8bb4cfa5c"
   ],
   "map": "chromium-768x1024-canvas-pair-diff-common.ppm",
   "mapHash": "d4f7e2581d5a572640534f518761726dad8c63e3e93577d9b5537164422acbcc",
   "decision": "APTO CLASSIFICADO (C)"
  },
  {
   "id": "R07",
   "engine": "chromium",
   "width": 1024,
   "height": 768,
   "state": "native",
   "type": "common",
   "variants": [
    "before",
    "after"
   ],
   "dimensions": [
    [
     660,
     150
    ],
    [
     660,
     150
    ]
   ],
   "differentPixels": 116,
   "maxDelta": 1,
   "bbox": [
    303,
    122,
    357,
    125
   ],
   "files": [
    "chromium-1024x768-before-native-common.png",
    "chromium-1024x768-after-native-common.png"
   ],
   "rgbaHashes": [
    "fefdacaad71abd477fcece15fa7336e02088a2d5bce36f5b031066c610a6511e",
    "3b9ab382e92d3021effd3f84c386c2e0efe67db92e846f3aaf3091634059ea79"
   ],
   "map": "chromium-1024x768-native-pair-diff-common.ppm",
   "mapHash": "8649e9fa35d312af5787ffe2491494daac8768800342596523e9fed4f6ec5226",
   "decision": "APTO CLASSIFICADO (C)"
  },
  {
   "id": "R08",
   "engine": "chromium",
   "width": 1024,
   "height": 768,
   "state": "canvas",
   "type": "common",
   "variants": [
    "before",
    "after"
   ],
   "dimensions": [
    [
     660,
     990
    ],
    [
     660,
     990
    ]
   ],
   "differentPixels": 116,
   "maxDelta": 1,
   "bbox": [
    303,
    962,
    357,
    965
   ],
   "files": [
    "chromium-1024x768-before-canvas-common.png",
    "chromium-1024x768-after-canvas-common.png"
   ],
   "rgbaHashes": [
    "b32a4b58d39c771ad056e5d1dec29f6b0369302b9623cc304fb254bed06cc80a",
    "c9e91e29d05f8721988bd1390ad4637baa34407035f8d58326c454bae8c647be"
   ],
   "map": "chromium-1024x768-canvas-pair-diff-common.ppm",
   "mapHash": "513eae439db1be1d536015ed32bf447042e4136f1dd89cefc9ff30224a0b93a1",
   "decision": "APTO CLASSIFICADO (C)"
  },
  {
   "id": "R09",
   "engine": "chromium",
   "width": 1280,
   "height": 800,
   "state": "native",
   "type": "common",
   "variants": [
    "before",
    "after"
   ],
   "dimensions": [
    [
     660,
     150
    ],
    [
     660,
     150
    ]
   ],
   "differentPixels": 119,
   "maxDelta": 4,
   "bbox": [
    96,
    86,
    357,
    125
   ],
   "files": [
    "chromium-1280x800-before-native-common.png",
    "chromium-1280x800-after-native-common.png"
   ],
   "rgbaHashes": [
    "07857606a998a08d26d44208edda6ed280ce44a3a8033243cf270b6f11987cb3",
    "91107930c4f516e22a2372f96ab93fb311de645fa3e520d384f2d585b212ab00"
   ],
   "map": "chromium-1280x800-native-pair-diff-common.ppm",
   "mapHash": "577fd3a68200c735075f92825225ceac38551c95df5cbb391d5b9ba687637b34",
   "decision": "APTO CLASSIFICADO (C)"
  },
  {
   "id": "R10",
   "engine": "chromium",
   "width": 1280,
   "height": 800,
   "state": "canvas",
   "type": "common",
   "variants": [
    "before",
    "after"
   ],
   "dimensions": [
    [
     660,
     990
    ],
    [
     660,
     990
    ]
   ],
   "differentPixels": 116,
   "maxDelta": 1,
   "bbox": [
    303,
    962,
    357,
    965
   ],
   "files": [
    "chromium-1280x800-before-canvas-common.png",
    "chromium-1280x800-after-canvas-common.png"
   ],
   "rgbaHashes": [
    "b32a4b58d39c771ad056e5d1dec29f6b0369302b9623cc304fb254bed06cc80a",
    "c9e91e29d05f8721988bd1390ad4637baa34407035f8d58326c454bae8c647be"
   ],
   "map": "chromium-1280x800-canvas-pair-diff-common.ppm",
   "mapHash": "513eae439db1be1d536015ed32bf447042e4136f1dd89cefc9ff30224a0b93a1",
   "decision": "APTO CLASSIFICADO (C)"
  },
  {
   "id": "R11",
   "engine": "chromium",
   "width": 800,
   "height": 1280,
   "state": "native",
   "type": "common",
   "variants": [
    "before",
    "after"
   ],
   "dimensions": [
    [
     442,
     150
    ],
    [
     442,
     150
    ]
   ],
   "differentPixels": 116,
   "maxDelta": 1,
   "bbox": [
    194,
    122,
    248,
    125
   ],
   "files": [
    "chromium-800x1280-before-native-common.png",
    "chromium-800x1280-after-native-common.png"
   ],
   "rgbaHashes": [
    "f2a6a0198a65871346584a07e08cac684f0e1034f688db89b48895f7944fc42c",
    "b9f86a8fd408a88b6e5c6307aa87f0d4815618bf975600df53fdd91ee2fc9cdd"
   ],
   "map": "chromium-800x1280-native-pair-diff-common.ppm",
   "mapHash": "1b082313ba8ba1b5e434e345e92ac57d319db4e1a9c953150880d85410b27348",
   "decision": "APTO CLASSIFICADO (C)"
  },
  {
   "id": "R12",
   "engine": "chromium",
   "width": 800,
   "height": 1280,
   "state": "canvas",
   "type": "common",
   "variants": [
    "before",
    "after"
   ],
   "dimensions": [
    [
     442,
     663
    ],
    [
     442,
     663
    ]
   ],
   "differentPixels": 116,
   "maxDelta": 1,
   "bbox": [
    194,
    635,
    248,
    638
   ],
   "files": [
    "chromium-800x1280-before-canvas-common.png",
    "chromium-800x1280-after-canvas-common.png"
   ],
   "rgbaHashes": [
    "ba98016a7a0a72068dc02f2ea0e0c8a7bfbae27c033814fd888f693ce63850f4",
    "b1db3f61c116871939822f317f66c7247aad58a9d9501829b757ab1893e1977f"
   ],
   "map": "chromium-800x1280-canvas-pair-diff-common.ppm",
   "mapHash": "c2390dd0b90cbdffb9a4a0c06d73b9f040d1004fb3f5b6e2315a16a090b027e2",
   "decision": "APTO CLASSIFICADO (C)"
  },
  {
   "id": "R13",
   "engine": "chromium",
   "width": 1440,
   "height": 900,
   "state": "native",
   "type": "common",
   "variants": [
    "before",
    "after"
   ],
   "dimensions": [
    [
     660,
     150
    ],
    [
     660,
     150
    ]
   ],
   "differentPixels": 119,
   "maxDelta": 4,
   "bbox": [
    201,
    86,
    357,
    125
   ],
   "files": [
    "chromium-1440x900-before-native-common.png",
    "chromium-1440x900-after-native-common.png"
   ],
   "rgbaHashes": [
    "af0224f0408ee2a23c10c295f7e1e6e606c1e496da716a26f6ab3d5f63f1bf63",
    "6f54ae6609a1e4aa67a87c35d5007bf4677122952b6ae61be5f4c50db7edfd79"
   ],
   "map": "chromium-1440x900-native-pair-diff-common.ppm",
   "mapHash": "b4f7f474e95d0f7ce85c9bd2274f88ffd71a282967bef4f75d1807047629ed83",
   "decision": "APTO CLASSIFICADO (C)"
  },
  {
   "id": "R14",
   "engine": "chromium",
   "width": 1440,
   "height": 900,
   "state": "canvas",
   "type": "common",
   "variants": [
    "before",
    "after"
   ],
   "dimensions": [
    [
     660,
     990
    ],
    [
     660,
     990
    ]
   ],
   "differentPixels": 116,
   "maxDelta": 1,
   "bbox": [
    303,
    962,
    357,
    965
   ],
   "files": [
    "chromium-1440x900-before-canvas-common.png",
    "chromium-1440x900-after-canvas-common.png"
   ],
   "rgbaHashes": [
    "b32a4b58d39c771ad056e5d1dec29f6b0369302b9623cc304fb254bed06cc80a",
    "c9e91e29d05f8721988bd1390ad4637baa34407035f8d58326c454bae8c647be"
   ],
   "map": "chromium-1440x900-canvas-pair-diff-common.ppm",
   "mapHash": "513eae439db1be1d536015ed32bf447042e4136f1dd89cefc9ff30224a0b93a1",
   "decision": "APTO CLASSIFICADO (C)"
  },
  {
   "id": "R15",
   "engine": "chromium",
   "width": 1920,
   "height": 1080,
   "state": "native",
   "type": "common",
   "variants": [
    "before",
    "after"
   ],
   "dimensions": [
    [
     660,
     150
    ],
    [
     660,
     150
    ]
   ],
   "differentPixels": 116,
   "maxDelta": 1,
   "bbox": [
    303,
    122,
    357,
    125
   ],
   "files": [
    "chromium-1920x1080-before-native-common.png",
    "chromium-1920x1080-after-native-common.png"
   ],
   "rgbaHashes": [
    "54d0fb703de6ff64a3a4dd3018b60d7e95a5a496cb715d402a293c9418feee99",
    "706fa71c850e6b76b0db1db2d5a2e4d40106c720ebf6301204d93da0f555fd2b"
   ],
   "map": "chromium-1920x1080-native-pair-diff-common.ppm",
   "mapHash": "8649e9fa35d312af5787ffe2491494daac8768800342596523e9fed4f6ec5226",
   "decision": "APTO CLASSIFICADO (C)"
  },
  {
   "id": "R16",
   "engine": "chromium",
   "width": 1920,
   "height": 1080,
   "state": "canvas",
   "type": "common",
   "variants": [
    "before",
    "after"
   ],
   "dimensions": [
    [
     660,
     990
    ],
    [
     660,
     990
    ]
   ],
   "differentPixels": 116,
   "maxDelta": 1,
   "bbox": [
    303,
    962,
    357,
    965
   ],
   "files": [
    "chromium-1920x1080-before-canvas-common.png",
    "chromium-1920x1080-after-canvas-common.png"
   ],
   "rgbaHashes": [
    "b32a4b58d39c771ad056e5d1dec29f6b0369302b9623cc304fb254bed06cc80a",
    "c9e91e29d05f8721988bd1390ad4637baa34407035f8d58326c454bae8c647be"
   ],
   "map": "chromium-1920x1080-canvas-pair-diff-common.ppm",
   "mapHash": "513eae439db1be1d536015ed32bf447042e4136f1dd89cefc9ff30224a0b93a1",
   "decision": "APTO CLASSIFICADO (C)"
  },
  {
   "id": "R17",
   "engine": "chromium",
   "width": 1080,
   "height": 1920,
   "state": "native",
   "type": "common",
   "variants": [
    "before",
    "after"
   ],
   "dimensions": [
    [
     660,
     150
    ],
    [
     660,
     150
    ]
   ],
   "differentPixels": 116,
   "maxDelta": 1,
   "bbox": [
    303,
    122,
    357,
    125
   ],
   "files": [
    "chromium-1080x1920-before-native-common.png",
    "chromium-1080x1920-after-native-common.png"
   ],
   "rgbaHashes": [
    "2c25b499fff333b7dae6d17813d8464ab38d8fb4114b0c1029556e71bc8ab158",
    "4f537523c09be4e50bf8227ff2ac73fb1a7a51ef06f878614b1c6ba4f4a3e5e4"
   ],
   "map": "chromium-1080x1920-native-pair-diff-common.ppm",
   "mapHash": "8649e9fa35d312af5787ffe2491494daac8768800342596523e9fed4f6ec5226",
   "decision": "APTO CLASSIFICADO (C)"
  },
  {
   "id": "R18",
   "engine": "chromium",
   "width": 1080,
   "height": 1920,
   "state": "canvas",
   "type": "common",
   "variants": [
    "before",
    "after"
   ],
   "dimensions": [
    [
     660,
     990
    ],
    [
     660,
     990
    ]
   ],
   "differentPixels": 116,
   "maxDelta": 1,
   "bbox": [
    303,
    962,
    357,
    965
   ],
   "files": [
    "chromium-1080x1920-before-canvas-common.png",
    "chromium-1080x1920-after-canvas-common.png"
   ],
   "rgbaHashes": [
    "b32a4b58d39c771ad056e5d1dec29f6b0369302b9623cc304fb254bed06cc80a",
    "c9e91e29d05f8721988bd1390ad4637baa34407035f8d58326c454bae8c647be"
   ],
   "map": "chromium-1080x1920-canvas-pair-diff-common.ppm",
   "mapHash": "513eae439db1be1d536015ed32bf447042e4136f1dd89cefc9ff30224a0b93a1",
   "decision": "APTO CLASSIFICADO (C)"
  },
  {
   "id": "R19",
   "engine": "chromium",
   "width": 320,
   "height": 568,
   "state": "native",
   "type": "repeat",
   "variants": [
    "after",
    "after"
   ],
   "dimensions": [
    [
     254,
     150
    ],
    [
     254,
     150
    ]
   ],
   "differentPixels": 27,
   "maxDelta": 14,
   "bbox": [
    10,
    71,
    107,
    95
   ],
   "files": [
    "chromium-320x568-after-native-aligned.png",
    "chromium-320x568-after-native-repeat.png"
   ],
   "rgbaHashes": [
    "4ba7c891a122ef07c6646a00d2e892c6e1a7ba2a558bb1506eb01775a99fe9fa",
    "eeaa7b1972dd1647047eca14411f1843b363763df03bf8ad5529fc9fc416a2c1"
   ],
   "map": "chromium-320x568-after-native-diff-aligned-repeat.ppm",
   "mapHash": "1b1539902fc7df86b8800801ecf30f5675feb6a09c39129beee4fd9112ed5bee",
   "decision": "APTO CLASSIFICADO (C)"
  },
  {
   "id": "R20",
   "engine": "chromium",
   "width": 320,
   "height": 568,
   "state": "native",
   "type": "restored",
   "variants": [
    "after",
    "after"
   ],
   "dimensions": [
    [
     254,
     150
    ],
    [
     254,
     150
    ]
   ],
   "differentPixels": 27,
   "maxDelta": 14,
   "bbox": [
    10,
    71,
    107,
    95
   ],
   "files": [
    "chromium-320x568-after-native-aligned.png",
    "chromium-320x568-after-native-control-restored.png"
   ],
   "rgbaHashes": [
    "4ba7c891a122ef07c6646a00d2e892c6e1a7ba2a558bb1506eb01775a99fe9fa",
    "eeaa7b1972dd1647047eca14411f1843b363763df03bf8ad5529fc9fc416a2c1"
   ],
   "map": "chromium-320x568-after-native-diff-aligned-control-restored.ppm",
   "mapHash": "1b1539902fc7df86b8800801ecf30f5675feb6a09c39129beee4fd9112ed5bee",
   "decision": "APTO CLASSIFICADO (C)"
  },
  {
   "id": "R21",
   "engine": "chromium",
   "width": 900,
   "height": 1440,
   "state": "native",
   "type": "restored",
   "variants": [
    "after",
    "after"
   ],
   "dimensions": [
    [
     542,
     150
    ],
    [
     542,
     150
    ]
   ],
   "differentPixels": 423,
   "maxDelta": 166,
   "bbox": [
    244,
    62,
    318,
    125
   ],
   "files": [
    "chromium-900x1440-after-native-aligned.png",
    "chromium-900x1440-after-native-control-restored.png"
   ],
   "rgbaHashes": [
    "50592fa86ed4362e65774031c240817ba358e96b455084b39c8190a698955da7",
    "df4db42ac7356d5a12c02401ba72e87568d226d5013bef379fe64e1303e3d077"
   ],
   "map": "chromium-900x1440-after-native-diff-aligned-control-restored.ppm",
   "mapHash": "4d75d5c82ba622be085c2ce45106b87c1a30018b9b28d15e3cd3e4a91e330faf",
   "decision": "APTO CLASSIFICADO (C)"
  },
  {
   "id": "R22",
   "engine": "chromium",
   "width": 1920,
   "height": 1080,
   "state": "native",
   "type": "restored",
   "variants": [
    "after",
    "after"
   ],
   "dimensions": [
    [
     660,
     150
    ],
    [
     660,
     150
    ]
   ],
   "differentPixels": 116,
   "maxDelta": 1,
   "bbox": [
    303,
    122,
    357,
    125
   ],
   "files": [
    "chromium-1920x1080-after-native-aligned.png",
    "chromium-1920x1080-after-native-control-restored.png"
   ],
   "rgbaHashes": [
    "54d0fb703de6ff64a3a4dd3018b60d7e95a5a496cb715d402a293c9418feee99",
    "706fa71c850e6b76b0db1db2d5a2e4d40106c720ebf6301204d93da0f555fd2b"
   ],
   "map": "chromium-1920x1080-after-native-diff-aligned-control-restored.ppm",
   "mapHash": "8649e9fa35d312af5787ffe2491494daac8768800342596523e9fed4f6ec5226",
   "decision": "APTO CLASSIFICADO (C)"
  }
 ]
};
const registryDigest='20078b6854d9ed5467178dfa5b6439b27f41bfaff9c98c1162cc6de8f1c3ca17';
const verifyRegistry=r=>{
 assert.equal(sha(JSON.stringify(r)),registryDigest,'AUD-V01-COMP/v1 registry integrity');
 assert.equal(r.rows.length,22);
 assert.equal(new Set(r.rows.map(x=>x.id)).size,22);
 assert.deepEqual(['common','repeat','restored'].map(t=>r.rows.filter(x=>x.type===t).length),[18,1,3]);
};
verifyRegistry(reviewedRegistry);
const freezeDeep=x=>{if(x&&typeof x==='object'){for(const v of Object.values(x))freezeDeep(v);Object.freeze(x);}return x;};
freezeDeep(reviewedRegistry);
report.reviewedRegistry={version:reviewedRegistry.version,approval:reviewedRegistry.approval,referenceHead:reviewedRegistry.referenceHead,artifact:reviewedRegistry.artifact,artifactSha256:reviewedRegistry.artifactSha256,digest:registryDigest,entries:22};
report.runtime=[];report.classifications=[];
const pwRequire=createRequire(import.meta.url);
const installedPlaywright=pwRequire('playwright/package.json').version;
const browserManifest=JSON.parse(readFileSync(resolve(pwRequire.resolve('playwright-core/package.json'),'..','browsers.json'),'utf8')).browsers;
const chromiumBuild=String(browserManifest.find(x=>x.name==='chromium')?.revision);
const headlessBuild=String(browserManifest.find(x=>x.name==='chromium-headless-shell')?.revision);
const runtimeMatches=r=>r?.engine==='chromium'&&r.version===reviewedRegistry.chromium&&r.playwright===reviewedRegistry.playwright&&r.build===reviewedRegistry.build&&r.headlessBuild===reviewedRegistry.build;
const recordRuntime=(engine,browser,phase)=>{
 const r={engine:engine.name(),version:browser.version(),playwright:installedPlaywright,build:engine.name()==='chromium'?chromiumBuild:String(browserManifest.find(x=>x.name==='webkit')?.revision),headlessBuild:engine.name()==='chromium'?headlessBuild:null,executablePath:engine.executablePath(),phase,launch:'default headless'};
 report.runtime.push(r);console.log('E1 runtime',JSON.stringify(r));
 assert.equal(r.playwright,reviewedRegistry.playwright,'Playwright version');
 if(r.engine==='chromium')assert.ok(runtimeMatches(r),'Chromium runtime differs from reviewed register');
 return r;
};
const cameraIdentity=(rec,state,type)=>({engine:rec.engine,width:rec.width,height:rec.height,state,type,variants:type==='common'?['before','after']:[rec.variant,rec.variant]});
const metricIdentity=(m,mapHash)=>({dimensions:m?.dimensions,differentPixels:m?.differentPixels,maxDelta:m?.maxDelta,bbox:m?.bbox,files:m?.files?.map(f=>relative(out,f)),rgbaHashes:m?.rgbaHashes,map:m?.map?relative(out,m.map):undefined,mapHash});
const classifyResidual=(identity,metric,mapHash,runtime,abPass,reg=reviewedRegistry)=>{
 verifyRegistry(reg);
 assert.equal(abPass,true,'A/B required before C');
 assert.ok(metric&&Array.isArray(metric.dimensions)&&metric.dimensions.length===2&&Array.isArray(metric.rgbaHashes)&&metric.rgbaHashes.length===2&&metric.rgbaHashes.every(h=>/^[a-f0-9]{64}$/.test(h)),'missing raster evidence');
 if(metric.equal===true){
  assert.equal(metric.differentPixels,0);assert.equal(metric.maxDelta,0);assert.equal(metric.bbox,null);assert.deepEqual(metric.dimensions[0],metric.dimensions[1]);assert.equal(metric.rgbaHashes[0],metric.rgbaHashes[1]);
  return {status:'PASS_EXACT',id:null};
 }
 assert.equal(metric.equal,false,'invalid equality state');
 assert.ok(runtimeMatches(runtime),'unreviewed runtime');
 assert.ok(metric.differentPixels>0&&metric.map&&/^[a-f0-9]{64}$/.test(mapHash||''),'missing difference/map evidence');
 const candidate={...identity,...metricIdentity(metric,mapHash)};
 const row=reg.rows.find(({id,decision,...r})=>{try{assert.deepEqual(candidate,r);return true;}catch{return false;}});
 assert.ok(row&&row.decision==='APTO CLASSIFICADO (C)','unreviewed raster divergence '+JSON.stringify(candidate));
 return {status:'PASS_CLASSIFIED',id:row.id,decision:row.decision};
};
const applyClassification=(rec,state,type,metric,abPass)=>{
 const identity=cameraIdentity(rec,state,type);let result;
 try{result=classifyResidual(identity,metric,metric?.map?fileHash(metric.map):undefined,rec.runtime,abPass);}
 catch(e){result={status:'FAIL_UNCLASSIFIED',error:String(e.message)};}
 const item={identity,result,metric,runtime:rec.runtime};report.classifications.push(item);
 console.log('E1 classification',JSON.stringify({identity,result}));
 assert.notEqual(result.status,'FAIL_UNCLASSIFIED',result.error);
 return result;
};
const registryCounterexamples=()=>{
 const row=reviewedRegistry.rows[0],{id,decision,dimensions,differentPixels,maxDelta,bbox,files,rgbaHashes,map,mapHash,...identity}=row;
 const m={dimensions,differentPixels,maxDelta,bbox,files:files.map(x=>out+'/'+x),rgbaHashes,map:out+'/'+map,equal:false};
 const rt={engine:'chromium',version:reviewedRegistry.chromium,playwright:reviewedRegistry.playwright,build:reviewedRegistry.build,headlessBuild:reviewedRegistry.build};
 assert.deepEqual(classifyResidual(identity,m,mapHash,rt,true),{status:'PASS_CLASSIFIED',id,decision});
 const exact={...m,equal:true,differentPixels:0,maxDelta:0,bbox:null,rgbaHashes:[rgbaHashes[0],rgbaHashes[0]]};
 assert.equal(classifyResidual(identity,exact,undefined,rt,true).status,'PASS_EXACT');
 for(const bad of [{...m,rgbaHashes:['0'.repeat(64),rgbaHashes[1]]},{...m,differentPixels:differentPixels+1},{...m,bbox:[0,0,1,1]},{...m,maxDelta:maxDelta+1},{...m,dimensions:[[1,1],[1,1]]},undefined])assert.throws(()=>classifyResidual(identity,bad,mapHash,rt,true));
 assert.throws(()=>classifyResidual(identity,m,'0'.repeat(64),rt,true));
 assert.throws(()=>classifyResidual({...identity,width:321},m,mapHash,rt,true));
 assert.throws(()=>classifyResidual({...identity,variants:['after','before']},m,mapHash,rt,true));
 assert.throws(()=>classifyResidual(identity,m,mapHash,{...rt,version:'0'},true));
 assert.throws(()=>classifyResidual(identity,m,mapHash,rt,false));
 const tampered=JSON.parse(JSON.stringify(reviewedRegistry));tampered.rows[0].rgbaHashes[0]='0'.repeat(64);
 assert.throws(()=>classifyResidual(identity,m,mapHash,rt,true,tampered),/registry integrity/);
 return 14;
};
report.registryCounterexamples=registryCounterexamples();
// E1-AUD-01: backing store evidence, not a screenshot or a claim that a
// presentation fixture is an optical reading. Real synthetic photo separately.
const canvasBacking=(p,selector)=>p.locator(selector).evaluate(async c=>{
 const ctx=c.getContext('2d');if(!ctx||!c.width||!c.height)throw Error('missing canvas backing store '+c.id);
 const data=ctx.getImageData(0,0,c.width,c.height).data;
 if(data.length!==c.width*c.height*4)throw Error('invalid canvas RGBA length');
 const digest=new Uint8Array(await crypto.subtle.digest('SHA-256',data));
 return {id:c.id,width:c.width,height:c.height,bytes:data.length,rgbaHash:Array.from(digest,x=>x.toString(16).padStart(2,'0')).join(''),hidden:c.hidden,display:getComputedStyle(c).display};
});
const expectedFixture=()=>{
 const data=Buffer.alloc(1000*1500*4);data.fill(Buffer.from([37,51,67,255]));
 const white=Buffer.alloc(760*4,255);
 for(let y=100;y<1175;y++)white.copy(data,(y*1000+120)*4);
 return sha(data);
};
const expectedFixtureHash=expectedFixture();
const assertBacking=(x,y)=>{assert.ok(x&&y&&x.bytes===x.width*x.height*4&&y.bytes===y.width*y.height*4&&/^[a-f0-9]{64}$/.test(x.rgbaHash)&&/^[a-f0-9]{64}$/.test(y.rgbaHash),'missing canvas data');assert.deepEqual(x,y,'canvas backing store');};
// E1-AUD-02: exact semantic state plus relative text boxes, stage/ancestor
// clipping and overlap by foreground stage layers, even pointer-events:none.
// Overlap is geometric evidence (not an opacity/raster threshold). Existing
// AV-COR-01 may remain only if the baseline geometry/coverage is unchanged.
const opticalPresentation=p=>p.evaluate(()=>{
 const stage=document.querySelector('#cameraStage');if(!stage)throw Error('missing stage');
 const sr=stage.getBoundingClientRect(),round=n=>Math.round(n*1000)/1000;
 const rect=r=>[r.left-sr.left,r.top-sr.top,r.right-sr.left,r.bottom-sr.top].map(round);
 const intersects=(a,b)=>{const v=[Math.max(a[0],b[0]),Math.max(a[1],b[1]),Math.min(a[2],b[2]),Math.min(a[3],b[3])];return v[2]>v[0]&&v[3]>v[1]?v:null;};
 const visible=e=>{if(!e.getClientRects().length)return false;for(let n=e;n;n=n.parentElement){const s=getComputedStyle(n);if(s.display==='none'||s.visibility==='hidden'||s.visibility==='collapse'||Number(s.opacity)===0||s.contentVisibility==='hidden')return false;}return true;};
 const children=[...stage.children],rank=e=>{const z=Number(getComputedStyle(e).zIndex);return [Number.isFinite(z)?z:0,children.indexOf(e)];};
 const higher=(a,b)=>a[0]>b[0]||(a[0]===b[0]&&a[1]>b[1]);
 const clipRect=n=>{const r=n.getBoundingClientRect();return rect({left:r.left+n.clientLeft,top:r.top+n.clientTop,right:r.left+n.clientLeft+n.clientWidth,bottom:r.top+n.clientTop+n.clientHeight});};
 const inspect=(selector)=>{
  const e=stage.querySelector(selector);if(!e)throw Error('missing protected '+selector);
  const s=getComputedStyle(e),shown=visible(e),boxes=shown?[...e.getClientRects()].map(rect):[];
  const range=document.createRange();range.selectNodeContents(e);
  const textBoxes=shown?[...range.getClientRects()].map(rect):[];
  const relevant=textBoxes.length?textBoxes:boxes;
  const clip=relevant.map(r=>{let v=r;for(let n=e;n&&v;n=n.parentElement){if(n===document.body||n===document.documentElement)break;const cs=getComputedStyle(n);if(n===stage||cs.overflowX!=='visible'||cs.overflowY!=='visible'){const c=clipRect(n);if(n!==stage){if(cs.overflowX==='visible'){c[0]=v[0];c[2]=v[2];}if(cs.overflowY==='visible'){c[1]=v[1];c[3]=v[3];}}v=intersects(v,c);}}return v;});
  let layer=e;while(layer.parentElement!==stage)layer=layer.parentElement;
  const occlusion=children.filter(n=>n!==layer&&visible(n)&&higher(rank(n),rank(layer))).map(n=>({layer:n.id||n.tagName,rank:rank(n),intersections:clip.map(r=>r?intersects(r,rect(n.getBoundingClientRect())):null)})).filter(n=>n.intersections.some(Boolean));
  const styleKeys=['display','visibility','opacity','contentVisibility','color','backgroundColor','backgroundImage','fontFamily','fontSize','fontWeight','lineHeight','textShadow','textDecorationLine','clipPath','maskImage','filter','backdropFilter','overflowX','overflowY','zIndex','pointerEvents'];
  return {selector,text:e.textContent,hidden:e.hidden,shown,attributes:[...e.attributes].filter(a=>a.name!=='style').map(a=>[a.name,a.value]),styles:Object.fromEntries(styleKeys.map(k=>[k,s[k]??null])),boxes,textBoxes,clip,occlusion};
 };
 return {stageHidden:stage.hidden,stageVisible:visible(stage),className:stage.className,items:['#cameraGrade','.camera-grade-title span','#cameraGradeValue','.camera-grade-accent','#cameraLiveBadge','#cameraStableStatus','#cameraCaptureStatus','#cameraReadStatus'].map(inspect)};
});
const assertPresentation=(a,b)=>{assert.ok(a&&b&&a.items?.length===8&&b.items?.length===8,'missing presentation evidence');assert.deepEqual(a,b,'optical text/visibility/clipping/occlusion');};
const auditFixture=async(p,state)=>{
 const canvas=await canvasBacking(p,'#cameraPreview'),presentation=await opticalPresentation(p);
 assert.equal(canvas.width,1000);assert.equal(canvas.height,1500);assert.equal(canvas.rgbaHash,expectedFixtureHash,'known fixture RGBA');
 assert.equal(canvas.hidden,state==='native');assert.equal(canvas.display==='none',state==='native');
 assert.equal(presentation.stageHidden,false);assert.equal(presentation.stageVisible,true);
 const item=sel=>presentation.items.find(x=>x.selector===sel);
 for(const [sel,text] of [['.camera-grade-title span','NOTA FINAL'],['#cameraGradeValue','1,00'],['#cameraStableStatus','Folha estável']]){const x=item(sel);assert.equal(x.text,text,sel+' text');assert.equal(x.shown,true,sel+' visible');assert.ok(x.textBoxes.length>0,sel+' text boxes');}
 for(const sel of ['.camera-grade-title span','#cameraGradeValue']){const x=item(sel);assert.deepEqual(x.clip,x.textBoxes,sel+' no text clipping');assert.deepEqual(x.occlusion,[],sel+' no foreground cover');}
 return {canvas,presentation};
};
const assertFixtureAudit=(a,b)=>{assert.ok(a&&b,'missing fixture audit');assertBacking(a.canvas,b.canvas);assertPresentation(a.presentation,b.presentation);};
const photoPresentation=p=>p.evaluate(()=>{
 const e=document.querySelector('#photoGrade');if(!e)throw Error('missing photo grade');
 const s=getComputedStyle(e),r=e.getBoundingClientRect();
 const range=document.createRange();range.selectNodeContents(e);
 const textRects=[...range.getClientRects()];const visible=!e.hidden&&s.display!=='none'&&s.visibility==='visible'&&Number(s.opacity)>0&&r.width>0&&r.height>0;
 const clipped=textRects.some(t=>t.left<r.left||t.right>r.right||t.top<r.top||t.bottom>r.bottom);
 return {text:e.textContent,visible,clipped,textBoxes:textRects.length,scoreData:{...document.querySelector('#scanScore').dataset},status:document.querySelector('#status').textContent};
});
const presentationCounterexamples=async(p,state,original)=>{
 // Real DOM mutations in the fixture, AFTER all raster captures. Restore all
 // inline/hidden/text state; no production code or pixel normalization.
 const check=async(label,selector,kind,value)=>{
  const e=p.locator(selector);
  const old=await e.evaluate((n,k)=>k==='text'?n.textContent:k==='hidden'?n.hidden:n.getAttribute('style'),kind);
  try{
   await e.evaluate((n,[k,v])=>{if(k==='text')n.textContent=v;else if(k==='hidden')n.hidden=v;else n.style.background=v;},[kind,value]);
   const mutated=await opticalPresentation(p);assert.throws(()=>assertPresentation(original.presentation,mutated),/optical text/);return label;
  }finally{await e.evaluate((n,[k,v])=>{if(k==='text')n.textContent=v;else if(k==='hidden')n.hidden=v;else if(v===null)n.removeAttribute('style');else n.setAttribute('style',v);},[kind,old]);assertFixtureAudit(original,await auditFixture(p,state));}
 };
 const passed=[];
 passed.push(await check('wrong grade','#cameraGradeValue','text','9,99'));
 passed.push(await check('hidden grade','#cameraGrade','hidden',true));
 passed.push(await check('changed indicator','#cameraStableStatus','text','Outro estado'));
 passed.push(await check('changed gradient','.camera-grade-accent','style','red'));
 const coverId='e1-test-cover';
 try{
  await p.evaluate(id=>{const e=document.createElement('div');e.id=id;e.style.cssText='position:absolute;inset:0;background:red;z-index:999;pointer-events:none';document.querySelector('#cameraStage').append(e);},coverId);
  const covered=await opticalPresentation(p);
  assert.ok(covered.items.find(x=>x.selector==='#cameraStableStatus').occlusion.some(x=>x.layer===coverId),'foreground indicator cover detected');
  assert.throws(()=>assertPresentation(original.presentation,covered),/optical text/);passed.push('indicator covered');
 }finally{await p.evaluate(id=>document.getElementById(id)?.remove(),coverId);assertFixtureAudit(original,await auditFixture(p,state));}
 const pixel=await p.locator('#cameraPreview').evaluate(c=>Array.from(c.getContext('2d').getImageData(0,0,1,1).data));
 try{
  await p.locator('#cameraPreview').evaluate((c,pixel)=>{const ctx=c.getContext('2d'),d=ctx.createImageData(1,1);d.data.set(pixel);d.data[0]^=1;ctx.putImageData(d,0,0);},pixel);
  const changed=await canvasBacking(p,'#cameraPreview');assert.throws(()=>assertBacking(original.canvas,changed),/canvas backing/);passed.push('canvas one-channel mutation');
 }finally{await p.locator('#cameraPreview').evaluate((c,pixel)=>{const ctx=c.getContext('2d'),d=ctx.createImageData(1,1);d.data.set(pixel);ctx.putImageData(d,0,0);},pixel);assertFixtureAudit(original,await auditFixture(p,state));}
 return passed;
};
// Decode PNG samples without a canvas/color conversion or compression equality.
function decodeScreenshot(png){
 assert.equal(png.subarray(0,8).toString('hex'),'89504e470d0a1a0a','PNG signature');
 let w,h,channels,ended=false;const chunks=[];
 for(let i=8;i<png.length;){
  assert.ok(i+12<=png.length,'PNG chunk header');const n=png.readUInt32BE(i),kind=png.toString('ascii',i+4,i+8);
  assert.ok(i+12+n<=png.length,'PNG chunk bounds');const data=png.subarray(i+8,i+8+n);i+=12+n;
  if(kind==='IHDR'){assert.equal(n,13);assert.equal(w,undefined);w=data.readUInt32BE(0);h=data.readUInt32BE(4);assert.ok(w>0&&h>0&&w*h<=10000000,'PNG dimensions');assert.equal(data[8],8);assert.ok([2,6].includes(data[9]),'PNG RGB/RGBA');channels=data[9]===2?3:4;assert.deepEqual([...data.subarray(10)],[0,0,0],'PNG compression/filter/interlace');}
  if(kind==='IDAT')chunks.push(data);
  if(kind==='tRNS')throw Error('Unexpected PNG transparency chunk');
  if(kind==='IEND'){assert.equal(n,0);assert.equal(i,png.length);ended=true;break;}
 }
 assert.ok(ended&&w&&h&&channels&&chunks.length,'complete PNG');
 const stride=w*channels,raw=inflateSync(Buffer.concat(chunks),{maxOutputLength:(stride+1)*h});assert.equal(raw.length,(stride+1)*h,'PNG scanlines');
 const rgba=Buffer.alloc(w*h*4);let prev=Buffer.alloc(stride),row=Buffer.alloc(stride);
 const paeth=(a,b,c)=>{const p=a+b-c,pa=Math.abs(p-a),pb=Math.abs(p-b),pc=Math.abs(p-c);return pa<=pb&&pa<=pc?a:pb<=pc?b:c;};
 for(let y=0;y<h;y++){
  const start=y*(stride+1),filter=raw[start];assert.ok(filter<=4,'PNG row filter');
  for(let x=0;x<stride;x++){const a=x>=channels?row[x-channels]:0,b=prev[x],c=x>=channels?prev[x-channels]:0;const v=filter===0?0:filter===1?a:filter===2?b:filter===3?Math.floor((a+b)/2):paeth(a,b,c);row[x]=(raw[start+1+x]+v)&255;}
  for(let x=0;x<w;x++){const i=x*channels,j=(y*w+x)*4;rgba[j]=row[i];rgba[j+1]=row[i+1];rgba[j+2]=row[i+2];rgba[j+3]=channels===4?row[i+3]:255;}
  [prev,row]=[row,prev];
 }
 return {w,h,rgba};
}
function pixelDifference(a,b,map){
 const result={dimensions:[[a.w,a.h],[b.w,b.h]],rgbaHashes:[sha(a.rgba),sha(b.rgba)],equal:false,differentPixels:null,bbox:null,maxDelta:null};
 if(a.w!==b.w||a.h!==b.h)return result;
 let count=0,max=0,x0=a.w,y0=a.h,x1=-1,y1=-1;
 const image=map?Buffer.alloc(a.w*a.h*3):null;
 for(let j=0;j<a.rgba.length;j+=4){
  let delta=0;for(let c=0;c<4;c++)delta=Math.max(delta,Math.abs(a.rgba[j+c]-b.rgba[j+c]));
  if(!delta)continue;const i=j/4,x=i%a.w,y=Math.floor(i/a.w);count++;max=Math.max(max,delta);x0=Math.min(x0,x);y0=Math.min(y0,y);x1=Math.max(x1,x);y1=Math.max(y1,y);
  if(image)image.fill(255,i*3,i*3+3);
 }
 if(count&&image){writeFileSync(map,Buffer.concat([Buffer.from('P6\n'+a.w+' '+a.h+'\n255\n'),image]));result.map=map;}
 // Half-open bounding box; difference map includes every changed pixel.
 return {...result,equal:count===0,differentPixels:count,bbox:count?[x0,y0,x1+1,y1+1]:null,maxDelta:max};
}
const comparePng=(a,b,map)=>{
 const x=readFileSync(a),y=readFileSync(b),pngHashes=[sha(x),sha(y)];
 return {files:[a,b],pngHashes,pngEqual:pngHashes[0]===pngHashes[1],...pixelDifference(decodeScreenshot(x),decodeScreenshot(y),map)};
};
const pixelCounterexamples=()=>{
 // Independent 2x5 PNG fixtures exercise all five filters in RGB and RGBA.
 const fixtures=[
 ['iVBORw0KGgoAAAANSUhEUgAAAAIAAAAFCAIAAADg0arLAAAAJ0lEQVR4nGMQNItuWHqK0a94Rn5+PpMtGDA3T10Rdi2MBcjMz7cFANEXC8SIjk8+AAAAAElFTkSuQmCC','11365bff80a5caff4e7398ffbde207ff8bb0d5fffa1f44ffc8ed12ff375c81ff052a4fff7499beff'],
 ['iVBORw0KGgoAAAANSUhEUgAAAAIAAAAFCAYAAABvsz2cAAAALUlEQVR4nGMQNItuWHrqvQijX/GMvVOAgMkWCpibp67Y9fJlZiYLiDdliq0tAJPmEaEMoepmAAAAAElFTkSuQmCC','11365b80a5caef144e7398bde2072c518bb0d5fa1f44698ec8ed12375c81a6cb052a4f7499bee308']];
 for(const [png,expected] of fixtures){const d=decodeScreenshot(Buffer.from(png,'base64'));assert.deepEqual([d.w,d.h],[2,5]);assert.equal(d.rgba.toString('hex'),expected);}
 const a={w:2,h:1,rgba:Buffer.from([1,2,3,255,4,5,6,255])};
 assert.equal(pixelDifference(a,a).equal,true);
 for(let c=0;c<4;c++){const b={...a,rgba:Buffer.from(a.rgba)};b.rgba[4+c]--;const d=pixelDifference(a,b);assert.equal(d.equal,false);assert.equal(d.differentPixels,1);assert.equal(d.maxDelta,1);assert.deepEqual(d.bbox,[1,0,2,1]);}
 assert.equal(pixelDifference(a,{...a,w:1,h:2}).equal,false);return 8;
};
report.pixelCounterexamples=pixelCounterexamples();
const compareCapture=(base,left,right)=>comparePng(base+'-'+left+'.png',base+'-'+right+'.png',base+'-diff-'+left+'-'+right+'.ppm');
const requirePixels=(metric,label)=>{assert.equal(metric.equal,true,label+' '+JSON.stringify(metric));};
const recordPixelGate=(metric,label)=>{if(!metric.equal)report.failures.push(label+' '+JSON.stringify(metric));};
// Test-only fixture alignment: preserve the unmodified screenshot and geometry,
// then translate the relative-positioned stage rigidly to an integer CSS pixel
// origin. No resize, style overrides of descendants, tolerance, or pixel masking.
const settle=async p=>p.evaluate(async()=>{await document.fonts.ready;await new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r)));});
// All four resolved offsets must account exactly for the measured translation.
// Only then restore the stage offsets for the intra-case comparison. The
// baseline/candidate comparison still compares every original offset.
const offsets=styles=>Object.fromEntries(['left','right','top','bottom'].map(k=>[k,styles[k]]));
const px=value=>{assert.match(value,/^-?(?:\d+(?:\.\d+)?|\.\d+)px$/,'resolved pixel offset');return Number(value.slice(0,-2));};
const verifyTranslation=(original,aligned,dx,dy)=>{
 const a=original[0],b=aligned[0];assert.equal(a.id,'cameraStage');assert.equal(b.id,a.id);
 assert.deepEqual(b.rawRect,[a.rawRect[0]+dx,a.rawRect[1]+dy,a.rawRect[2],a.rawRect[3]],'exact stage displacement');
 const before=offsets(a.styles),after=offsets(b.styles),expected={left:dx,right:-dx,top:dy,bottom:-dy};
 for(const k of Object.keys(expected))assert.equal(px(after[k])-px(before[k]),expected[k]||0,'resolved '+k+' displacement');
 const rigid=comparableGeometry(aligned);rigid[0].styles={...rigid[0].styles,...before};
 assert.deepEqual(rigid,comparableGeometry(original),'rigid fixture translation');
 return {before,after,expected,displacement:[dx,dy]};
};
const translationCounterexamples=()=>{
 const row={id:'cameraStage',hidden:false,rect:[0,0,254,150],rawRect:[33,417.59375,254,150],clientRects:[[0,0,254,150]],styles:{left:'0px',right:'0px',top:'0px',bottom:'0px',position:'relative'}};
 const child={...row,id:'child',rect:[2,3,0,0],rawRect:[35,420.59375,0,0],clientRects:[[2,3,0,0]]};
 const aligned={...row,rawRect:[33,418,254,150],styles:{...row.styles,top:'0.40625px',bottom:'-0.40625px'}};
 const moved={...child,rawRect:[35,421,0,0]};
 verifyTranslation([row,child],[aligned,moved],0,.40625);
 for(const k of ['left','right','top','bottom'])assert.throws(()=>verifyTranslation([row,child],[{...aligned,styles:{...aligned.styles,[k]:'1px'}},moved],0,.40625));
 assert.throws(()=>verifyTranslation([row,child],[{...aligned,rawRect:[33,419,254,150]},moved],0,.40625));
 assert.throws(()=>verifyTranslation([row,child],[aligned,{...moved,hidden:true}],0,.40625));
 assert.throws(()=>verifyTranslation([row,child],[aligned,{...moved,rect:[2,4,0,0],clientRects:[[2,4,0,0]]}],0,.40625));
 assert.throws(()=>verifyTranslation([row,child],[aligned,{...moved,styles:{...moved.styles,left:'1px'}}],0,.40625));
 return 9;
};
report.translationCounterexamples=translationCounterexamples();
// Preserve the real element screenshots; use document-coordinate clipping for
// the strict raster comparison so fixed shell chrome cannot enter by auto-scroll.
// Explicit scroll restoration is required, not a positional tolerance.
const stagePosition=p=>p.evaluate(()=>{const r=document.querySelector('#cameraStage').getBoundingClientRect();return {scroll:[scrollX,scrollY],viewport:[innerWidth,innerHeight],rect:[r.x,r.y,r.width,r.height],documentRect:[r.x+scrollX,r.y+scrollY,r.width,r.height]};});
const restoreScroll=async(p,xy)=>{await p.evaluate(([x,y])=>window.scrollTo({left:x,top:y,behavior:'instant'}),xy);await settle(p);assert.deepEqual((await stagePosition(p)).scroll,xy,'exact scroll restoration');};
const captureDocument=async(p,file,log)=>{
 const saved=await stagePosition(p);log.saved=saved;
 try{
  await restoreScroll(p,[0,0]);const zero=await stagePosition(p);log.before=zero;
  assert.deepEqual(zero.documentRect,saved.documentRect,'document position before capture');assert.deepEqual(zero.viewport,saved.viewport,'viewport before capture');
  const [x,y,width,height]=zero.documentRect;assert.ok([x,y,width,height].every(Number.isInteger)&&width>0&&height>0,'integer document clip');
  // At scroll zero, fixed topbar must not intersect the document clip.
  const external=await p.evaluate(([x,y,w,h])=>{
   const stage=document.querySelector('#cameraStage'),topbar=document.querySelector('.teacher-shell-topbar');
   const intersection=e=>{const r=e.getBoundingClientRect(),v=[Math.max(x,r.left)-x,Math.max(y,r.top)-y,Math.min(x+w,r.right)-x,Math.min(y+h,r.bottom)-y];return r.width>0&&r.height>0&&v[2]>v[0]&&v[3]>v[1]?v:null;};
   const visible=e=>{for(let n=e;n;n=n.parentElement){const s=getComputedStyle(n);if(s.display==='none'||s.visibility==='hidden'||s.visibility==='collapse'||Number(s.opacity)===0)return false;}return true;};
   // Explicitly measure external positioned layers, independent of pointer
   // events, only when their real boxes intersect the optical document clip.
   const layers=[...document.querySelectorAll('body *')].filter(e=>!stage.contains(e)&&!e.contains(stage)&&intersection(e)).filter(e=>['absolute','fixed','sticky'].includes(getComputedStyle(e).position)&&visible(e)).map(e=>({id:e.id||e.className?.baseVal||String(e.className||e.tagName),position:getComputedStyle(e).position,zIndex:getComputedStyle(e).zIndex,intersection:intersection(e)}));
   return {topbar:Boolean(topbar&&intersection(topbar)),layers};
  },zero.documentRect);
  log.externalOcclusion=external;
  assert.equal(external.topbar,false,'shell overlaps document clip');
  await p.screenshot({path:file,fullPage:true,clip:{x,y,width,height},animations:'disabled'});log.after=await stagePosition(p);
  const png=readFileSync(file);assert.equal(png.readUInt32BE(16),width,'PNG width');assert.equal(png.readUInt32BE(20),height,'PNG height');return sha(png);
 }finally{await restoreScroll(p,saved.scroll);log.restored=await stagePosition(p);assert.deepEqual(log.restored,saved,'document/viewport/scroll restoration');}
};
// Preserve all composed rasters. Exact repeats under common conditions and
// geometric restoration remain mandatory. Reviewed C exceptions are decided
// only in the pair gate, after the independent A/B evidence has passed.
const rasterControls=async(p,base,entry,original,placement,rec)=>{
 const card=p.locator('#corrigir'),stage=p.locator('#cameraStage'),saved=await stagePosition(p);
 const parent=await card.evaluate(e=>{const cs=getComputedStyle(e);return {inline:e.getAttribute('style'),background:cs.backgroundColor,backgroundImage:cs.backgroundImage,marginTop:cs.marginTop};});
 const control={parent,saved,captures:{}};entry.control=control;
 const capture=async(name)=>{const log=control.captures[name]={};return captureDocument(p,base+'-'+name+'.png',log);};
 try{
  // First change only the external card surface, without moving the stage.
  await card.evaluate(e=>{e.style.backgroundColor='white';});await settle(p);
  assert.equal(await card.evaluate(e=>getComputedStyle(e).backgroundColor),'rgb(255, 255, 255)');
  assert.deepEqual(await stagePosition(p),saved,'backdrop control placement');assert.deepEqual(comparableGeometry(await geometry(p)),comparableGeometry(original),'backdrop control geometry');
  control.whiteHash=await capture('white');
  // Second change only document position, keeping the same white surface.
  // The positive margin moves the whole card rather than modifying the optical subtree.
  const target=1024,delta=target-saved.documentRect[1];assert.ok(delta>=0,'common document origin');
  const initialMargin=px(parent.marginTop)+delta;
  await card.evaluate((e,m)=>{e.style.marginTop=m+'px';},initialMargin);await restoreScroll(p,[0,0]);
  // One measured correction for collapsed adjacent margins, no offset search.
  const measured=await stagePosition(p),residual=target-measured.documentRect[1];
  control.positionCorrection={target,initialMargin,measured,residual,finalMargin:initialMargin+residual};
  if(residual!==0){await card.evaluate((e,m)=>{e.style.marginTop=m+'px';},initialMargin+residual);await restoreScroll(p,[0,0]);}
  const common=await stagePosition(p);control.commonOrigin=common.documentRect;assert.deepEqual(common.documentRect,[saved.documentRect[0],target,saved.documentRect[2],saved.documentRect[3]],'common document position');
  assert.deepEqual(comparableGeometry(await geometry(p)),comparableGeometry(original),'common position geometry');
  control.commonSurface=await card.evaluate(e=>{const cs=getComputedStyle(e);return {color:cs.backgroundColor,image:cs.backgroundImage};});
  control.commonHash=await capture('common');control.commonRepeatHash=await capture('common-repeat');control.commonRepeatDiff=compareCapture(base,'common','common-repeat');recordPixelGate(control.commonRepeatDiff,base+' common same-source repeat');
  control.commonPresentation=await opticalPresentation(p);assertPresentation(entry.auditBefore.presentation,control.commonPresentation);
  if(rec.width===390&&rec.height===844){
   const accent=p.locator('.camera-grade-accent'),inline=await accent.getAttribute('style');
   try{await accent.evaluate(e=>{e.style.background='red';});await settle(p);control.mutationHash=await capture('mutation');control.mutationDiff=compareCapture(base,'common','mutation');assert.equal(control.mutationDiff.equal,false,'visible overlay mutation must change RGBA');assert.ok(control.mutationDiff.differentPixels>0,'mutation changes pixels at equal dimensions');}
   finally{await accent.evaluate((e,v)=>{if(v===null)e.removeAttribute('style');else e.setAttribute('style',v);},inline);await settle(p);}
   control.mutationRestoredHash=await capture('mutation-restored');control.mutationRestoredDiff=compareCapture(base,'common','mutation-restored');requirePixels(control.mutationRestoredDiff,'overlay mutation restoration');
  }
 }finally{
  await card.evaluate((e,v)=>{if(v===null)e.removeAttribute('style');else e.setAttribute('style',v);},parent.inline);await restoreScroll(p,saved.scroll);
  assert.equal(await card.getAttribute('style'),parent.inline,'external surface restoration');
  control.restored=await stagePosition(p);
  assert.deepEqual(control.restored,saved,'control placement restoration');assert.deepEqual(comparableGeometry(await geometry(p)),comparableGeometry(original),'control geometry restoration');
  control.restoredHash=await capture('control-restored');control.restoredDiff=compareCapture(base,'aligned','control-restored');
  control.restoredPresentation=await opticalPresentation(p);assertPresentation(entry.auditBefore.presentation,control.restoredPresentation);
 }
};
// Use the same strict gate for the pair and its focused counterexamples.
const assertRestorationProof=entry=>{
 assert.ok(entry.control.restored&&entry.restoredPosition,'missing restoration proof');
 assert.deepEqual(entry.control.restored,entry.control.saved,'control restoration');assert.deepEqual(entry.restoredPosition,entry.initial,'stage restoration');
};
const restorationCounterexamples=()=>{
 const position=()=>({scroll:[0,17],viewport:[390,844],rect:[33,400,324,150],documentRect:[33,417,324,150]});
 const valid={control:{saved:position(),restored:position()},initial:position(),restoredPosition:position()};
 assertRestorationProof(valid);
 assert.throws(()=>assertRestorationProof({...valid,control:{saved:position()}}),/missing restoration proof/);
 assert.throws(()=>assertRestorationProof({...valid,restoredPosition:undefined}),/missing restoration proof/);
 assert.throws(()=>assertRestorationProof({...valid,control:{saved:position(),restored:{...position(),documentRect:[33,418,324,150]}}}),/control restoration/);
 assert.throws(()=>assertRestorationProof({...valid,control:{saved:position(),restored:{...position(),scroll:[0,18]}}}),/control restoration/);
 assert.throws(()=>assertRestorationProof({...valid,restoredPosition:{...position(),scroll:[0,18]}}),/stage restoration/);
 return 6;
};
report.restorationCounterexamples=restorationCounterexamples();
const opticalRaster=async(p,prefix,state,rec)=>{
 const stage=p.locator('#cameraStage');await stage.scrollIntoViewIfNeeded();await settle(p);
 const base=out+'/'+prefix+'-'+state,raw=base+'-raw.png',aligned=base+'-aligned.png',repeat=base+'-repeat.png';
 const initial=await stagePosition(p),entry={initial,captures:{}};rec.raster??={};rec.raster[state]=entry;
 // The backing store was read before the first capture; do not add a second
 // pre-capture readback (which can change Chromium's canvas backend).
 entry.auditBefore={canvas:rec.proofs[state+'Audit'].canvas,presentation:await opticalPresentation(p)};assertFixtureAudit(rec.proofs[state+'Audit'],entry.auditBefore);
 await stage.screenshot({path:raw,animations:'disabled'});entry.rawHash=fileHash(raw);entry.rawAfter=await stagePosition(p);await restoreScroll(p,initial.scroll);assert.deepEqual(await stagePosition(p),initial,'raw capture restoration');
 const original=await geometry(p);
 const placement=await stage.evaluate(e=>{const r=e.getBoundingClientRect(),cs=getComputedStyle(e);return {x:r.x,y:r.y,w:r.width,h:r.height,position:cs.position,top:cs.top,left:cs.left,bottom:cs.bottom,right:cs.right,inline:e.getAttribute('style'),dpr:devicePixelRatio,scroll:[scrollX,scrollY]};});
 entry.placement=placement;
 assert.equal(placement.position,'relative');assert.equal(placement.top,'0px');assert.equal(placement.left,'0px');assert.equal(placement.bottom,'0px');assert.equal(placement.right,'0px');assert.equal(placement.dpr,1);
 try{
  const dx=Math.round(placement.x)-placement.x,dy=Math.round(placement.y)-placement.y;entry.requestedDisplacement=[dx,dy];await stage.evaluate((e,xy)=>{e.style.left=xy[0]+'px';e.style.top=xy[1]+'px';},[dx,dy]);await restoreScroll(p,placement.scroll);
  const alignedGeometry=await geometry(p);entry.alignedGeometry=alignedGeometry;
  const alignedRect=alignedGeometry[0].rawRect;entry.alignedRect=alignedRect;
  assert.equal(alignedRect[0]%1,0,'aligned x phase');assert.equal(alignedRect[1]%1,0,'aligned y phase');
  entry.resolvedOffsets={before:offsets(original[0].styles),after:offsets(alignedGeometry[0].styles)};
  entry.translation=verifyTranslation(original,alignedGeometry,dx,dy);
  const alignedPosition=await stagePosition(p);entry.legacyBefore=alignedPosition;
  const legacy=base+'-element-aligned.png';await stage.screenshot({path:legacy,animations:'disabled'});entry.legacyHash=fileHash(legacy);entry.legacyAfter=await stagePosition(p);await restoreScroll(p,alignedPosition.scroll);assert.deepEqual(await stagePosition(p),alignedPosition,'element capture restoration');
  entry.alignedHash=await captureDocument(p,aligned,entry.captures.aligned={});
  entry.repeatHash=await captureDocument(p,repeat,entry.captures.repeat={});entry.repeatDiff=compareCapture(base,'aligned','repeat');
  try{await rasterControls(p,base,entry,alignedGeometry,placement,rec);}catch(e){report.failures.push(prefix+' '+state+' raster diagnostic '+String(e.stack||e));}
  return entry.alignedHash;
 }finally{
  await stage.evaluate((e,inline)=>{if(inline===null)e.removeAttribute('style');else e.setAttribute('style',inline);},placement.inline);await restoreScroll(p,placement.scroll);
  const restored=await geometry(p);entry.restoredOffsets=offsets(restored[0].styles);entry.restoredPosition=await stagePosition(p);
  assert.equal(await stage.getAttribute('style'),placement.inline,'inline restoration');assert.deepEqual(comparableGeometry(restored),comparableGeometry(original),'fixture restoration');assert.deepEqual(restored[0].rawRect,original[0].rawRect,'stage position restoration');assert.deepEqual(entry.restoredPosition,initial,'stage document/viewport/scroll restoration');
  entry.auditRestored=await auditFixture(p,state);assertFixtureAudit(entry.auditBefore,entry.auditRestored);
 }
};
const getDownload=async(p,id,file)=>{const [dl]=await Promise.all([p.waitForEvent('download',{timeout:30000}),p.locator(id).click()]);assert.equal(await dl.failure(),null);await dl.saveAs(file);return fileHash(file)};
// Preflight first, then residual dimensions (Chromium first), then full matrix.
const phaseFor=([w,h])=>w===390&&h===844?'preflight':(w===320&&h===568)||(w===900&&h===1440)?'residual':'matrix';
report.preflight=[];report.preflightPairs=[];report.rasterDiagnostics=[];report.residual=[];
const caseName=r=>r.engine+'-'+r.width+'x'+r.height+'-'+r.variant;
const pairCache=new Map();
function rasterPair(b,a,state){
 const key=a.engine+'-'+a.width+'x'+a.height+'-'+state;
 if(pairCache.has(key))return pairCache.get(key);
 const x=b.raster?.[state],y=a.raster?.[state],diag={engine:a.engine,width:a.width,height:a.height,state,beforeOrigin:x?.control?.commonOrigin,afterOrigin:y?.control?.commonOrigin,beforeCorrection:x?.control?.positionCorrection,afterCorrection:y?.control?.positionCorrection,metrics:{},errors:[]};
 const hashes={raw:'rawHash','element-aligned':'legacyHash',aligned:'alignedHash',repeat:'repeatHash',white:'whiteHash',common:'commonHash','common-repeat':'commonRepeatHash','control-restored':'restoredHash'};
 for(const [name,hash] of Object.entries(hashes)){
  const control=['white','common','common-repeat','control-restored'].includes(name),u=control?x?.control?.[hash]:x?.[hash],v=control?y?.control?.[hash]:y?.[hash];
  if(!u||!v){diag.errors.push('missing '+name);continue;}
  try{const m=comparePng(out+'/'+caseName(b)+'-'+state+'-'+name+'.png',out+'/'+caseName(a)+'-'+state+'-'+name+'.png',out+'/'+key+'-pair-diff-'+name+'.ppm');assert.deepEqual(m.pngHashes,[u,v],'recorded raster hashes');diag.metrics[name]=m;}
  catch(e){diag.errors.push(name+' '+String(e.message));}
 }
 // Preserve original hash-equality fields; decoded RGBA is the strict gate.
 diag.rawEqual=diag.metrics.raw?.pngEqual===true;diag.elementAlignedEqual=diag.metrics['element-aligned']?.pngEqual===true;diag.documentEqual=diag.metrics.aligned?.pngEqual===true;diag.whiteEqual=diag.metrics.white?.pngEqual===true;diag.commonEqual=diag.metrics.common?.pngEqual===true;diag.commonRgbaEqual=diag.metrics.common?.equal===true;
 try{assert.ok(x?.control?.commonOrigin&&y?.control?.commonOrigin,'common origin missing');assert.deepEqual(x.control.commonOrigin,y.control.commonOrigin,'cross-variant common origin');assert.equal(x.control.commonOrigin[1],1024);
  assert.deepEqual(x.control.commonSurface,y.control.commonSurface,'common external surface');assert.equal(x.control.commonSurface.color,'rgb(255, 255, 255)');
  // A/B must pass before a single C classification is eligible.
  assert.ok(b.proofs[state]&&a.proofs[state]&&b.proofs.cameraHidden&&a.proofs.cameraHidden,'missing optical geometry');
  for(const name of [state,'cameraHidden'])assert.deepEqual(comparableGeometry(b.proofs[name]),comparableGeometry(a.proofs[name]),name);
  assertFixtureAudit(b.proofs[state+'Audit'],a.proofs[state+'Audit']);
  compareProof(b,a,'cameraHiddenAudit');compareProof(b,a,'svgDom');
  const photo=(a.width===390&&a.height===844)||(a.width===1440&&a.height===900);
  if(photo)for(const name of ['photoGrade','scoreData','photoCanvas','photoPresentation'])compareProof(b,a,name);
  if(a.width===1440&&a.height===900){for(const name of ['svg','json','png','jpg','pdfRaster','print'])compareProof(b,a,name);if(a.engine==='chromium')compareProof(b,a,'printRaster');}
  if(a.width===390&&a.height===844){compareProof(b,a,'auditCounterexamples');assert.equal(a.proofs.auditCounterexamples.length,6);}
  for(const [rec,entry] of [[b,x],[a,y]]){
   assertFixtureAudit(rec.proofs[state+'Audit'],entry.auditBefore);assertFixtureAudit(entry.auditBefore,entry.auditRestored);
   assertPresentation(entry.auditBefore.presentation,entry.control.commonPresentation);assertPresentation(entry.auditBefore.presentation,entry.control.restoredPresentation);
   assertRestorationProof(entry);
   for(const name of ['common','common-repeat']){const cap=entry.control.captures[name];assert.deepEqual(cap.before.scroll,[0,0]);assert.deepEqual(cap.before.documentRect,entry.control.commonOrigin);assert.deepEqual(cap.restored,cap.saved);assert.ok(cap.externalOcclusion&&Array.isArray(cap.externalOcclusion.layers),'missing external occlusion evidence');}
   assert.equal(entry.control.commonRepeatDiff?.equal,true,'common same-source repeat must remain exact');
   assert.ok(entry.repeatDiff&&entry.control.restoredDiff,'missing original repeat/restoration raster');
   if(a.width===390&&a.height===844){assert.ok(entry.control.mutationDiff?.differentPixels>0,'missing mutation proof');assert.equal(entry.control.mutationRestoredDiff?.equal,true,'mutation restoration');}
  }
  // Common repeat is not another exception: both individual repetitions must
  // equal the corresponding common captures, so the repeated pair must have
  // exactly the same decoded difference as the classified common pair.
  assert.ok(diag.metrics.common&&diag.metrics['common-repeat'],'missing common pair');
  for(const name of ['aligned','repeat']){assert.ok(x.captures[name]?.externalOcclusion&&y.captures[name]?.externalOcclusion,'missing external occlusion evidence '+name);assert.deepEqual(x.captures[name].externalOcclusion,y.captures[name].externalOcclusion,'new external occlusion '+name);}
  for(const name of ['white','common','common-repeat','control-restored']){assert.ok(x.control.captures[name]?.externalOcclusion&&y.control.captures[name]?.externalOcclusion,'missing controlled external occlusion '+name);assert.deepEqual(x.control.captures[name].externalOcclusion,y.control.captures[name].externalOcclusion,'new controlled external occlusion '+name);}
  const semantic=m=>({dimensions:m.dimensions,rgbaHashes:m.rgbaHashes,equal:m.equal,differentPixels:m.differentPixels,bbox:m.bbox,maxDelta:m.maxDelta,mapHash:m.map?fileHash(m.map):null});
  assert.deepEqual(semantic(diag.metrics['common-repeat']),semantic(diag.metrics.common),'common repeat pair changed');
  assert.deepEqual(diag.errors,[],'complete original and diagnostic raster evidence required');
  diag.abPass=true;
  // Collect every decision, including failures; do not hide later residuals.
  const decisions=[];
  for(const [rec,entry] of [[b,x],[a,y]])for(const [type,metric] of [['repeat',entry.repeatDiff],['restored',entry.control.restoredDiff]]){
   try{decisions.push({variant:rec.variant,type,...applyClassification(rec,state,type,metric,true)});}catch(e){diag.errors.push(type+' '+rec.variant+' '+String(e.message));}
  }
  try{decisions.push({type:'common',...applyClassification(a,state,'common',diag.metrics.common,true)});}catch(e){diag.errors.push('common '+String(e.message));}
  diag.decisions=decisions;
 }catch(e){diag.errors.push(String(e.message));}
 diag.pass=diag.errors.length===0;pairCache.set(key,diag);report.rasterDiagnostics.push(diag);
 const summary=Object.fromEntries(Object.entries(diag.metrics).map(([k,m])=>[k,{pixels:m.differentPixels,bbox:m.bbox,maxDelta:m.maxDelta,dimensions:m.dimensions,pngEqual:m.pngEqual,pngHashes:m.pngHashes,rgbaHashes:m.rgbaHashes}]));
 console.log('E1 raster pair',key,diag.pass?'PASS':'FAIL',JSON.stringify({beforeOrigin:diag.beforeOrigin,afterOrigin:diag.afterOrigin,beforeCorrection:diag.beforeCorrection,afterCorrection:diag.afterCorrection,metrics:summary,errors:diag.errors}));
 return diag;
}
const isCameraRaster=name=>name==='nativeRaster'||name==='canvasRaster';
const assertRasterPair=(b,a,name)=>{assert.ok(isCameraRaster(name),'not a camera raster '+name);const d=rasterPair(b,a,name.replace(/Raster$/,''));assert.equal(d.pass,true,name+' classified common-condition gate '+JSON.stringify(d.errors));};
const compareProof=(b,a,name)=>{assert.ok(Object.hasOwn(b.proofs,name)&&Object.hasOwn(a.proofs,name)&&b.proofs[name]!=null&&a.proofs[name]!=null,'missing proof '+name);if(isCameraRaster(name))return assertRasterPair(b,a,name);const g=['cameraHidden','native','canvas'].includes(name);assert.deepEqual(g?comparableGeometry(b.proofs[name]):b.proofs[name],g?comparableGeometry(a.proofs[name]):a.proofs[name],name);};
const dispatchCounterexamples=()=>{assert.equal(isCameraRaster('nativeRaster'),true);assert.equal(isCameraRaster('canvasRaster'),true);for(const name of ['pdfRaster','printRaster']){assert.equal(isCameraRaster(name),false);const a={proofs:{[name]:'a'.repeat(64)}},b={proofs:{[name]:'b'.repeat(64)}};compareProof(a,a,name);assert.throws(()=>compareProof(a,b,name));assert.throws(()=>compareProof(a,{proofs:{}},name),/missing proof/);}return 10;};
report.dispatchCounterexamples=dispatchCounterexamples();
try{for(const phase of ['preflight','residual','matrix']){for(const engine of [chromium,webkit]){const phaseSizes=sizes.filter(size=>phaseFor(size)===phase);if(!phaseSizes.length)continue;const browser=await engine.launch();try{const runtime=recordRuntime(engine,browser,phase);for(const [width,height] of phaseSizes){for(const variant of ['before','after']){
 const prefix=engine.name()+'-'+width+'x'+height+'-'+variant,rec={engine:engine.name(),width,height,variant,runtime,states:[],errors:[],requests:[],proofs:{}};report.cases.push(rec);
 const c=await browser.newContext({viewport:{width,height},deviceScaleFactor:1,locale:'pt-BR',reducedMotion:'reduce',serviceWorkers:'block',acceptDownloads:true});const inFlight=new Set();const handleRoute=async route=>{try{const req=route.request(),u=new URL(req.url());// Blob URLs resolve inside the browser, never through HTTP or a local file.
 if(u.protocol==='blob:'&&u.origin===origin)return await route.continue();if(u.protocol==='https:'&&u.origin===origin)return await route.fulfill(staticResponse(u,req.method()));if(u.origin==='https://salta-stats.dannyel-moises.workers.dev'){rec.requests.push({method:req.method(),path:u.pathname});const headers={'access-control-allow-origin':origin,'access-control-allow-credentials':'true','access-control-allow-methods':'GET,OPTIONS','access-control-allow-headers':'content-type'};if(req.method()==='OPTIONS')return await route.fulfill({status:204,headers});if(req.method()!=='GET'){rec.errors.push('unexpected write '+u.pathname);return await route.abort();}const data=u.pathname==='/auth/session'?{ok:true,authenticated:true,user:'synthetic-e1-only'}:u.pathname==='/assessments/v1/session'?{authenticated:true,principalId:'synthetic-e1-only',epoch:1,scoreFormatVersion:'salta-score-format-v1',embeddedLibraryVersion:'salta-embedded-library-v1',editorSnapshotVersion:'salta-editor-snapshot-v1',assessmentLifecycleVersion:'salta-assessment-lifecycle-v1'}:{grants:[]};return await route.fulfill({json:data,headers});}report.blockedExternalRequests++;rec.errors.push('external request '+u.origin);return await route.abort();}catch(e){rec.errors.push('interception failure: '+String(e.stack||e));try{await route.abort();}catch(abortError){rec.errors.push('interception abort failure: '+String(abortError));}}};await c.route('**/*',route=>{const task=handleRoute(route);inFlight.add(task);void task.finally(()=>inFlight.delete(task));return task;});
 const p=await c.newPage();p.setDefaultTimeout(15000);p.on('pageerror',e=>rec.errors.push(e.message));
 const vis=sel=>p.locator(sel).first().waitFor({state:'visible'}),click=sel=>p.locator(sel).first().click();const tab=async id=>{const l=p.locator('[data-view="'+id+'"]');await l.evaluate(e=>e.scrollIntoView({block:'center',behavior:'instant'}));await l.click();await vis('#'+id+'.active');assert.equal(await l.getAttribute('aria-current'),'page');};
 const shot=async(name,audit=true)=>{await p.evaluate(()=>document.fonts.ready);const metrics=await p.evaluate(()=>({width:innerWidth,scroll:document.documentElement.scrollWidth,nav:[...document.querySelectorAll('.module-nav button')].map(x=>({text:x.textContent,view:x.dataset.view,current:x.getAttribute('aria-current'),w:x.getBoundingClientRect().width,h:x.getBoundingClientRect().height}))}));const state={name,metrics,overflow:metrics.scroll>metrics.width+1};if(audit){await p.addScriptTag({content:axe});state.axe=await p.evaluate(async()=>{const r=await axe.run(document,{runOnly:{type:'tag',values:['wcag2a','wcag2aa','wcag21a','wcag21aa']}});return {violations:r.violations.map(v=>({id:v.id,targets:v.nodes.map(n=>n.target)})),incomplete:r.incomplete.map(v=>({id:v.id,targets:v.nodes.map(n=>n.target)}))}})}await p.screenshot({path:out+'/'+prefix+'-'+name+'.png',fullPage:true,animations:'disabled'});rec.states.push(state);if(variant==='after'&&state.overflow)report.failures.push(prefix+' '+name+' overflow');};
 try{
  await p.goto(origin+'/'+variant+'/plataforma/corretor-v2.html');await p.waitForFunction(()=>document.body.classList.contains('salta-auth-ready'));await vis('#savedAssessments');await vis('#assessmentTitle');
  assert.deepEqual(await p.locator('.module-nav button').evaluateAll(a=>a.map(e=>[e.dataset.view,e.textContent])),[['criar','Criar avaliação'],['corrigir','Corrigir cartões'],['cartoes','Cartão-resposta']]);assert.equal(await p.locator('#count').getAttribute('max'),'150');assert.deepEqual(await p.locator('#type option').allTextContents(),['A-D','A-E','C-E','CDU']);
  await p.locator('[data-view="criar"]').focus();await p.keyboard.press('Tab');assert.equal(await p.evaluate(()=>document.activeElement.dataset.view),'corrigir');await p.keyboard.press('Tab');assert.equal(await p.evaluate(()=>document.activeElement.dataset.view),'cartoes');await p.keyboard.press('Enter');await vis('#cartoes.active');await tab('criar');
  await shot('editor');await p.locator('#assessmentTitle').fill('Avaliação sintética E1');await p.locator('#assessmentSubject').fill('Matemática');await p.locator('#assessmentClass').fill('Turma sintética');await p.locator('#assessmentDate').fill('2026-11-30');await p.locator('#count').fill('5');await p.locator('#sectionLabel').fill('Bloco sintético');await click('#add');await vis('#sectionManager .section-item');await click('#identitySettings summary');await vis('#identityMode');await click('#headerSettings summary');await vis('#headerPreview svg');await shot('editor-config');
  await click('#generate');await vis('#preview svg');await vis('#cartoes.active');rec.proofs.svgDom=sha(await p.locator('#preview').innerHTML());await shot('preview');
  await p.locator('#cartoes details.export-options summary').nth(0).click();
  await p.locator('#cartoes details.export-options summary').nth(1).click();
  if(width===1440&&height===900){
   const files={svg:'#download',json:'#downloadJson',png:'#downloadPng',jpg:'#downloadJpg',pdf:'#printCard'};
   for(const [ext,id] of Object.entries(files)){const file=out+'/'+prefix+'-export.'+ext;rec.proofs[ext]=await getDownload(p,id,file);if(ext==='pdf'){execFileSync('pdftoppm',['-r','100','-png','-singlefile',file,out+'/'+prefix+'-export-pdf']);rec.proofs.pdfRaster=fileHash(out+'/'+prefix+'-export-pdf.png');}}
   await p.emulateMedia({media:'print'});try{rec.proofs.print=await p.locator('#preview svg').evaluate(e=>{const r=e.getBoundingClientRect(),s=getComputedStyle(e);return {w:r.width,h:r.height,viewBox:e.getAttribute('viewBox'),font:s.fontFamily,color:s.color,display:s.display}});if(engine===chromium){await p.pdf({path:out+'/'+prefix+'-print.pdf',printBackground:true,preferCSSPageSize:true});execFileSync('pdftoppm',['-r','100','-png','-singlefile',out+'/'+prefix+'-print.pdf',out+'/'+prefix+'-print']);rec.proofs.printRaster=fileHash(out+'/'+prefix+'-print.png');}else await p.screenshot({path:out+'/'+prefix+'-print.png',fullPage:true});}finally{await p.emulateMedia({media:'screen'});}
  }
  await tab('corrigir');await shot('correction');rec.proofs.cameraHidden=await geometry(p);rec.proofs.cameraHiddenAudit=await opticalPresentation(p);assert.equal(rec.proofs.cameraHiddenAudit.stageHidden,true);assert.equal(rec.proofs.cameraHiddenAudit.stageVisible,false);
  if((width===390&&height===844)||(width===1440&&height===900)){
   await p.locator('#loadManifest').setInputFiles({name:'modelo-sintetico.json',mimeType:'application/json',buffer:Buffer.from(JSON.stringify(model.manifest))});await p.waitForFunction(()=>document.querySelector('#scanModelStatus').textContent.includes('Modelo importado'));
   await p.locator('#file').setInputFiles(resolve(roots[variant],'corretor/v2/scan-safe/validation/moderate-A.png'));await p.waitForFunction(()=>document.getElementById('status').textContent.includes('Gabarito necessário'));
   await tab('criar');const keyPanel=p.locator('#criar details').filter({has:p.locator('#answerKey')});assert.equal(await keyPanel.count(),1);const summary=keyPanel.locator('summary');assert.equal(await summary.innerText(),'Gabarito para correção manual');await summary.click();await vis('#answerKey');const key=model.template.questions.map(q=>q.number+' A').join('\n');await p.locator('#answerKey').fill(key);assert.equal(await p.locator('#answerKey').inputValue(),key);await shot('manual-key');await tab('corrigir');await p.waitForFunction(()=>document.querySelector('#captureHistory').textContent.includes('nota final'));assert.equal(await p.locator('#photoGrade').innerText(),'Nota 1,00');rec.proofs.photoGrade=await p.locator('#photoGrade').innerText();rec.proofs.scoreData=await p.locator('#scanScore').evaluate(e=>({...e.dataset}));await vis('#canvas');rec.proofs.photoCanvas=await canvasBacking(p,'#canvas');rec.proofs.photoPresentation=await photoPresentation(p);assert.equal(rec.proofs.photoPresentation.text,'Nota 1,00');assert.equal(rec.proofs.photoPresentation.visible,true);assert.equal(rec.proofs.photoPresentation.clipped,false);await shot('photo-result');
  }
  // Controlled presentation-only states, distinct from the independent actual OMR harness.
  for(const [name,state] of [['native','video'],['canvas','canvas']]){
   try{rec.proofs[name]=await fixturePresentation(p,state);rec.proofs[name+'Audit']=await auditFixture(p,name);if(name==='canvas')await p.locator('#cameraStage').screenshot({path:out+'/'+prefix+'-optical-presentation.png',animations:'disabled'});rec.proofs[name+'Raster']=await opticalRaster(p,prefix,name,rec);if(name==='canvas'&&width===390&&height===844)rec.proofs.auditCounterexamples=await presentationCounterexamples(p,name,rec.proofs[name+'Audit']);}
   catch(e){report.failures.push(prefix+' '+name+' '+String(e.stack||e));try{await p.screenshot({path:out+'/'+prefix+'-'+name+'-failure.png',fullPage:true})}catch{}}
  }
  await p.evaluate(()=>{document.querySelector('#cameraStage').hidden=true;});
 }catch(e){report.failures.push(prefix+' '+e.stack);try{await p.screenshot({path:out+'/'+prefix+'-failure.png',fullPage:true})}catch{}}finally{try{await c.close();}catch(e){rec.errors.push('context cleanup '+String(e));}await Promise.allSettled([...inFlight]);if(rec.errors.length)report.failures.push(prefix+' errors '+rec.errors.join('; '));if(phase==='preflight'){const pass=['native','canvas','nativeAudit','canvasAudit','nativeRaster','canvasRaster','photoGrade','scoreData','photoCanvas','photoPresentation','auditCounterexamples'].every(n=>n in rec.proofs)&&rec.states.some(x=>x.name==='photo-result')&&!rec.errors.length&&!report.failures.some(x=>x.startsWith(prefix+' ')||x.startsWith(out+'/'+prefix+'-'));report.preflight.push({engine:engine.name(),variant,pass});console.log('E1 preflight',prefix,pass?'PASS':'FAIL');
 if(variant==='after'){const before=report.cases.find(x=>x.engine===rec.engine&&x.width===width&&x.height===height&&x.variant==='before');const pair={engine:rec.engine,width,height,pass:false};report.preflightPairs.push(pair);try{assert.ok(before);for(const state of ['native','canvas'])rasterPair(before,rec,state);for(const name of ['native','canvas','cameraHidden','cameraHiddenAudit','nativeAudit','canvasAudit','nativeRaster','canvasRaster','svgDom','photoGrade','scoreData','photoCanvas','photoPresentation','auditCounterexamples'])compareProof(before,rec,name);pair.pass=true;}catch(e){pair.error=String(e.message);report.failures.push(prefix+' preflight pair '+pair.error);}console.log('E1 preflight pair',rec.engine,pair.pass?'PASS':'FAIL');}
 }if(phase==='residual'&&variant==='after'){
  const before=report.cases.find(x=>x.engine===rec.engine&&x.width===width&&x.height===height&&x.variant==='before'),residual={engine:rec.engine,width,height,pass:false,errors:[]};report.residual.push(residual);
  for(const state of ['native','canvas'])try{assert.ok(before);assertRasterPair(before,rec,state+'Raster');}catch(e){residual.errors.push(String(e.message));}
  for(const name of ['native','canvas','cameraHidden','cameraHiddenAudit','nativeAudit','canvasAudit','svgDom'])try{assert.ok(before);compareProof(before,rec,name);}catch(e){residual.errors.push(String(e.message));}
  residual.pass=!residual.errors.length;console.log('E1 residual',prefix,residual.pass?'PASS':'FAIL',JSON.stringify(residual.errors));if(!residual.pass)report.failures.push(prefix+' residual '+JSON.stringify(residual.errors));
 }}
}}}finally{await browser.close();}}}}catch(e){report.failures.push('matrix execution '+String(e.stack||e));}
const targets=s=>(s?.axe?.violations||[]).flatMap(v=>v.targets.map(t=>v.id+' '+JSON.stringify(t)));
for(const a of report.cases.filter(x=>x.variant==='after')){
 const b=report.cases.find(x=>x.variant==='before'&&x.engine===a.engine&&x.width===a.width&&x.height===a.height),cmp={engine:a.engine,width:a.width,height:a.height,proofs:[],priorViolations:0,candidateViolations:0};report.comparisons.push(cmp);
 if(!b){report.failures.push('missing baseline '+a.engine+' '+a.width+'x'+a.height);continue;}
 for(const state of ['native','canvas'])rasterPair(b,a,state);
 for(const s of a.states){const old=b?.states.find(x=>x.name===s.name),prior=new Set(targets(old));cmp.priorViolations+=targets(old).length;cmp.candidateViolations+=targets(s).length;for(const x of targets(s))if(!prior.has(x))report.failures.push(a.engine+' '+a.width+'x'+a.height+' '+s.name+' new axe '+x);}
 const required=['svgDom','cameraHidden','cameraHiddenAudit','native','canvas','nativeAudit','canvasAudit','nativeRaster','canvasRaster'];
 const photo=(a.width===390&&a.height===844)||(a.width===1440&&a.height===900);
 if(photo)required.push('photoGrade','scoreData','photoCanvas','photoPresentation');
 if(a.width===390&&a.height===844)required.push('auditCounterexamples');
 if(a.width===1440&&a.height===900){required.push('svg','json','png','jpg','pdfRaster','print');if(a.engine==='chromium')required.push('printRaster');}
 const requiredStates=['editor','editor-config','preview','correction',...(photo?['manual-key','photo-result']:[])];
 for(const v of [a,b])for(const name of requiredStates)if(!v.states.some(x=>x.name===name&&x.axe))report.failures.push(v.engine+' '+v.width+'x'+v.height+' '+v.variant+' missing state/axe '+name);
 for(const name of ['svgDom','cameraHidden','cameraHiddenAudit','native','canvas','nativeAudit','canvasAudit','photoGrade','scoreData','photoCanvas','photoPresentation','auditCounterexamples','svg','json','png','jpg','pdfRaster','print','printRaster','nativeRaster','canvasRaster'])if(required.includes(name)||name in b.proofs||name in a.proofs){try{compareProof(b,a,name);cmp.proofs.push(name);}catch(e){report.failures.push(a.engine+' '+a.width+'x'+a.height+' '+name+' mismatch '+String(e.message).slice(0,600));}}
 if(!required.every(n=>cmp.proofs.includes(n)))report.failures.push('missing optical/preview proof '+a.engine+' '+a.width+'x'+a.height);
}
writeFileSync(out+'/browser.json',JSON.stringify(report,null,2));console.log('COR-VIS-01 cases',report.cases.length,'pairs',report.comparisons.length,'failures',report.failures.length);assert.equal(report.cases.length,48);assert.equal(report.comparisons.length,24);console.log('E1 residual summary',JSON.stringify(report.residual));for(const failure of report.failures)console.error('E1 failure:',failure);assert.equal(report.preflight.length,4);assert.equal(report.preflightPairs.length,2);assert.equal(report.residual.length,4);assert.ok(report.residual.every(x=>x.pass),'residual cases failed');assert.equal(report.rasterDiagnostics.length,48);assert.ok(report.rasterDiagnostics.every(x=>x.pass&&x.abPass),'classified common-condition raster failed');assert.equal(report.classifications.length,240,'48 common + 96 repeats + 96 restorations');assert.ok(report.classifications.every(x=>['PASS_EXACT','PASS_CLASSIFIED'].includes(x.result.status)),'unclassified raster');assert.equal(report.cases.filter(x=>x.proofs.auditCounterexamples?.length===6).length,4,'browser counterexamples');assert.ok(report.preflight.every(x=>x.pass),'preflight failed');assert.ok(report.preflightPairs.every(x=>x.pass),'preflight pair failed');assert.equal(report.cases.filter(x=>x.proofs.photoGrade==='Nota 1,00'&&x.states.some(y=>y.name==='photo-result')).length,8);assert.equal(report.productionRequests,0);assert.equal(report.blockedExternalRequests,0);assert.deepEqual(report.failures,[]);
