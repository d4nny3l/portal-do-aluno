// Uses preinstalled Playwright only; no production route or external network.
import {createRequire} from 'node:module';
import test from 'node:test';
import assert from 'node:assert/strict';
import {join} from 'node:path';
import {fixturePath,startFixture} from './fixtures/q2-catalog-loopback.mjs';
const pw=createRequire(import.meta.url)('playwright');
const screenshots=process.env.SALTA_Q2_SCREENSHOTS;
const names=(process.env.SALTA_BROWSERS??'chromium,webkit').split(',');
function contrast(rgb,bg){
 const lum=x=>x.match(/[\d.]+/g).slice(0,3).map(Number).map(x=>x/255).reduce((s,c,i)=>s+[.2126,.7152,.0722][i]*(c<=.04045?c/12.92:((c+.055)/1.055)**2.4),0);
 const a=lum(rgb),b=lum(bg);return (Math.max(a,b)+.05)/(Math.min(a,b)+.05);
}
for(const name of names)test('catalogue controls, focus and access in '+name,async()=>{
 const f=await startFixture();
 let browser;
 try{
  const executablePath=name==='chromium'?process.env.SALTA_CHROMIUM_PATH:undefined;
  browser=await pw[name].launch({headless:true,...(executablePath?{executablePath}:{})});
  const page=await browser.newPage({viewport:{width:1240,height:920},reducedMotion:'reduce'}), broken=[],requests=[];
  page.on('pageerror',e=>broken.push(String(e)));page.on('request',r=>requests.push(r.url()));
  await page.goto(f.origin+fixturePath);
  await page.getByRole('heading',{name:'Álgebra: equação do primeiro grau'}).waitFor();
  const results=page.getByRole('region',{name:'Resultados'}), search=page.getByRole('form',{name:'Pesquisar questões'});
  const pick=page.getByRole('button',{name:'Selecionar mat-01'});
  const header=page.getByRole('banner');
  assert.equal(await header.locator('img').evaluate(x=>x.complete&&x.naturalWidth>0),true);
  const colors=await search.getByRole('button',{name:'Buscar',exact:true}).evaluate(b=>{const s=getComputedStyle(b);return [s.color,s.backgroundColor];});
  assert.deepEqual(colors,['rgb(255, 255, 255)','rgb(22, 106, 166)']);
  const second=search.getByRole('button',{name:'Limpar filtros'});
  const secondary=await second.evaluate(b=>{const s=getComputedStyle(b);return [s.color,s.backgroundColor,s.borderTopColor];});
  assert.deepEqual(secondary,['rgb(23, 50, 77)','rgb(255, 255, 255)','rgb(129, 149, 168)']);
  const disabled=await page.getByRole('button',{name:'Anterior',exact:true}).evaluate(b=>{const s=getComputedStyle(b);return [s.color,s.backgroundColor,s.borderTopColor,s.opacity];});
  assert.deepEqual(disabled,['rgb(81, 101, 121)','rgb(245, 248, 251)','rgb(187, 199, 210)','1']);
  assert.ok(contrast(...colors)>=4.5,`contrast ${colors}`);
  assert.equal(await page.locator('.q2-grid').evaluate(e=>getComputedStyle(e).gridTemplateColumns.split(' ').length),2);
  await page.keyboard.press('Tab');await pick.focus();
  const ring=await pick.evaluate(b=>{const s=getComputedStyle(b);return [s.outlineColor,s.outlineWidth,s.outlineOffset];});
  assert.deepEqual(ring,['rgb(22, 106, 166)','3px','2px']);
  await page.keyboard.press('Enter');
  await page.getByText('1 questão nesta sessão.',{exact:true}).waitFor();
  if(screenshots)await page.screenshot({path:join(screenshots,name+'-desktop.png'),fullPage:true,animations:'disabled'});
  await page.getByRole('button',{name:'Ver enunciado de mat-01'}).click();
  await page.getByText('Resolva a equação 2x + 3 = 11.',{exact:true}).waitFor();
  assert.equal(await page.locator(':focus').getAttribute('id'),'q2-detail-title');
  await page.keyboard.press('Escape');
  assert.equal(await page.locator(':focus').getAttribute('aria-label'),'Ver enunciado de mat-01');
  await page.getByRole('button',{name:'Próxima',exact:true}).click();
  await page.getByText('Página 2',{exact:true}).waitFor();
  assert.equal(await page.locator(':focus').getAttribute('id'),'q2-result-title');
  await page.getByRole('button',{name:'Anterior',exact:true}).click();
  await page.getByText('Página 1',{exact:true}).waitFor();
  await search.getByLabel('Termo de busca').fill('equacao');
  await search.getByLabel('Tema',{exact:true}).selectOption('equacoes');
  await search.getByLabel('Dificuldade').selectOption('media');
  f.failNextSearch();await search.getByRole('button',{name:'Buscar',exact:true}).click();
  await page.getByText('Não foi possível atualizar. Mantivemos os resultados anteriores.').waitFor();
  await page.getByRole('heading',{name:'Área do retângulo'}).waitFor();
  await page.getByRole('button',{name:'Tentar novamente'}).click();
  await page.getByRole('heading',{name:'Equação em duas etapas'}).waitFor();
  assert.equal(await results.getByRole('heading',{name:'Área do retângulo'}).count(),0);
  await page.getByRole('button',{name:'Selecionar mat-06'}).click();
  let releaseDetail;
  const pauseDetail=new Promise(resolve=>{releaseDetail=resolve;});
  const detailRoute=async route=>{
    if(route.request().postDataJSON()?.id==='mat-06')await pauseDetail;
    await route.continue();
  };
  await page.route('**/__q2/detail',detailRoute);
  await page.reload();
  const removeFirst=page.getByRole('button',{name:'Remover mat-01'});
  await removeFirst.waitFor();await removeFirst.focus();
  releaseDetail();
  const selectedPanel=page.getByRole('complementary',{name:'Seleção nesta sessão'});
  await selectedPanel.getByText('Equação na feira',{exact:true}).waitFor();
  assert.equal(await page.locator(':focus').innerText(),'Remover mat-01');
  await page.unroute('**/__q2/detail',detailRoute);
  const refs=await page.evaluate(()=>JSON.parse(sessionStorage.getItem('salta.q2.fixture.references.v1')));
  assert.deepEqual(refs.refs,[{id:'mat-01',revision:1},{id:'mat-06',revision:1}]);assert.deepEqual(Object.keys(refs).sort(),['refs','tag']);
  await page.setViewportSize({width:360,height:800});
  assert.equal(await page.locator('.q2-grid').evaluate(e=>getComputedStyle(e).gridTemplateColumns.split(' ').length),1);
  assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
  if(screenshots)await page.screenshot({path:join(screenshots,name+'-mobile.png'),fullPage:true,animations:'disabled'});
  await page.getByRole('link',{name:'Ir para a seleção'}).click();
  // No hue required to distinguish both selection states: test the actual
  // display desaturated and assert text + official monochrome sprite names.
  await page.locator('#q2-root').evaluate(e=>{e.style.filter='grayscale(1)';});
  const selectedButton=page.getByRole('button',{name:/Selecionada mat-01/});
  const otherButton=page.getByRole('button',{name:'Selecionar mat-02'});
  assert.match(await selectedButton.locator('use').getAttribute('href'),/v2-check-circle$/);
  assert.match(await otherButton.locator('use').getAttribute('href'),/v2-plus$/);
  await page.getByRole('button',{name:'Remover mat-01'}).focus();await page.keyboard.press('Enter');
  assert.equal(await page.locator(':focus').innerText(),'Remover mat-06');
  await page.keyboard.press('Enter');
  await page.getByText('Nenhuma questão selecionada.',{exact:true}).waitFor();
  assert.equal(await page.locator(':focus').getAttribute('id'),'q2-selected-title');
  await page.locator('#q2-root').evaluate(e=>{e.style.removeProperty('filter');});
  await search.getByLabel('Buscar por').selectOption('id');await search.getByLabel('Termo de busca').fill('mat-99');
  await search.getByRole('button',{name:'Buscar',exact:true}).click();await page.getByText('Nenhuma questão encontrada.',{exact:true}).waitFor();
  await page.getByRole('button',{name:'Limpar filtros'}).click();await page.getByRole('heading',{name:'Álgebra: equação do primeiro grau'}).waitFor();
  await page.getByRole('button',{name:'Selecionar mat-01'}).click();
  f.hold('mat-02');
  await page.getByRole('button',{name:'Próxima',exact:true}).click();
  await page.getByText(/O catálogo mudou\. Voltamos à primeira página/).waitFor();
  await page.getByRole('button',{name:'Remover mat-01'}).waitFor();
  f.expire();await search.getByRole('button',{name:'Buscar',exact:true}).click();
  await page.getByText('Sessão da amostra encerrada. Recarregue para continuar.').waitFor();
  assert.equal(await page.evaluate(()=>sessionStorage.length),0);
  assert.equal(await page.getByRole('heading',{name:'Álgebra: equação do primeiro grau'}).count(),0);
  assert.deepEqual(broken,[]);
  assert.equal(requests.some(u=>!u.startsWith(f.origin+'/__q2/')),false);
 }finally{await browser?.close();await f.close();}
});

for(const name of names)test('private draft autosave, retry and resume in '+name,async()=>{
 const f=await startFixture();let browser;
 try{
  const executablePath=name==='chromium'?process.env.SALTA_CHROMIUM_PATH:undefined;
  browser=await pw[name].launch({headless:true,...(executablePath?{executablePath}:{})});
  const page=await browser.newPage({viewport:{width:1240,height:930},reducedMotion:'reduce'});
  const pageErrors=[], requests=[], addBodies=[], commands=[];
  page.on('pageerror',e=>pageErrors.push(String(e)));
  page.on('request',req=>{
   requests.push(req.url());
   if(req.url().endsWith('/draft-apply')){
     const data=req.postDataJSON();commands.push(data);
     if(data?.command?.type==='add')addBodies.push(data);
   }
  });
  await page.goto(f.origin+fixturePath);
  const draft=page.getByRole('region',{name:'Rascunho de avaliação'});
  const saved=n=>page.getByText('Salvo · revisão '+n+'.',{exact:true}).waitFor();
  const act=async(name,n)=>{await draft.getByRole('button',{name,exact:true}).click();await saved(n);};
  await act('Criar rascunho',1);
  for(const id of ['mat-01','mat-02'])await page.getByRole('button',{name:'Selecionar '+id,exact:true}).click();
  f.loseNextDraftReceipt();
  await draft.getByRole('button',{name:'Adicionar selecionadas ao rascunho'}).click();
  await page.getByText('Não foi possível confirmar a gravação. A edição local foi mantida.').waitFor();
  await page.getByRole('button',{name:'Remover mat-01',exact:true}).waitFor();
  await act('Tentar a mesma gravação',2);
  await page.getByText('Nenhuma questão selecionada.',{exact:true}).waitFor();
  assert.equal(addBodies.length,2);assert.deepEqual(addBodies[0],addBodies[1]);
  const title=draft.getByLabel('Título do rascunho');
  const warnNow=()=>page.evaluate(()=>{const signal=new Event('beforeunload',{cancelable:true});window.dispatchEvent(signal);return signal.defaultPrevented;});
  await title.fill('Avaliação inicial');
  await page.getByText('Edição não confirmada.',{exact:true}).waitFor();
  assert.equal(await page.locator(':focus').getAttribute('id'),'q3-draft-title');
  assert.equal(await warnNow(),true);
  await saved(3); // valid input is committed while the field stays focused
  assert.equal(await title.inputValue(),'Avaliação inicial');
  assert.equal(await warnNow(),false);
  let releaseMove, seenMove;
  const postponeMove=new Promise(resolve=>{releaseMove=resolve;});
  const moveRequested=new Promise(resolve=>{seenMove=resolve;});
  const holdMove=async route=>{
    if(route.request().postDataJSON()?.command?.type==='move'){
      const reply=await route.fetch();
      seenMove();await postponeMove;await route.fulfill({response:reply});
    }else await route.continue();
  };
  await page.route('**/__q2/draft-apply',holdMove);
  await title.fill('Avaliação local');
  await draft.getByRole('button',{name:'Subir mat-02',exact:true}).click();
  // The title receipt already advanced the queue, but the new move is still
  // awaiting acknowledgement. Old cleanup may not expose a premature retry.
  let observeTimeout;
  try{await Promise.race([moveRequested,new Promise((_,reject)=>{observeTimeout=setTimeout(()=>reject(new Error('queued move was not requested')),5000);})]);}
  finally{clearTimeout(observeTimeout);}
  await page.getByText('Salvando rascunho…',{exact:true}).waitFor();
  assert.equal(await page.locator('#q3-retry').isHidden(),true);
  assert.equal(commands.filter(x=>x.command.type==='move').length,1);
  releaseMove();await saved(5); // title is rev 4, the queued move is rev 5
  await page.unroute('**/__q2/draft-apply',holdMove);
  assert.equal(await title.inputValue(),'Avaliação local');
  assert.equal(commands.filter(x=>x.command.type==='move').length,1);
  assert.equal(commands.find(x=>x.command.type==='move').expectedRevision,4);
  const list=draft.getByRole('list',{name:'Ordem no rascunho'});
  assert.match(await list.getByRole('listitem').first().innerText(),/mat-02/);
  assert.equal(await page.locator(':focus').getAttribute('aria-label'),'Descer mat-02');
  const shared=draft.getByLabel('Pontos por questão');
  await shared.fill('1,2345');
  await page.getByText('Edição não confirmada. Informe um valor positivo com até três casas decimais.',{exact:true}).waitFor();
  assert.equal(await shared.getAttribute('aria-invalid'),'true');
  assert.equal(await warnNow(),true);
  const sentBeforeInvalid=commands.length;
  await page.evaluate(()=>new Promise(resolve=>setTimeout(resolve,550)));
  assert.equal(commands.length,sentBeforeInvalid);
  await draft.getByText('Valor total: 2 pontos',{exact:true}).waitFor();
  await shared.fill('1,250');await shared.press('Enter');await saved(6);
  await draft.getByText('Valor total: 2,5 pontos',{exact:true}).waitFor();
  await draft.getByLabel('Pontuação',{exact:true}).selectOption('individual');await saved(7);
  const own=draft.getByLabel('Pontos de mat-02');
  await own.fill('0,75');await own.press('Enter');await saved(8);
  await draft.getByText('Valor total: 2 pontos',{exact:true}).waitFor();
  await act('Desfazer',9);await draft.getByText('Valor total: 2,5 pontos',{exact:true}).waitFor();
  await act('Refazer',10);await draft.getByText('Valor total: 2 pontos',{exact:true}).waitFor();
  await draft.getByLabel('Pontuação',{exact:true}).selectOption('shared');
  await page.getByText('Informe os pontos comuns para aplicar a pontuação compartilhada.',{exact:true}).waitFor();
  const common=draft.getByLabel('Pontos compartilhados para aplicar',{exact:true});
  assert.equal(await common.inputValue(),'');
  await draft.getByText('Valor total: 2 pontos',{exact:true}).waitFor();
  await common.fill('1,3');await common.press('Enter');await saved(11);
  await draft.getByText('Valor total: 2,6 pontos',{exact:true}).waitFor();
  await act('Desfazer',12);
  if(screenshots)await page.screenshot({path:join(screenshots,name+'-draft-desktop.png'),fullPage:true,animations:'disabled'});
  await page.reload();
  await page.getByText('Rascunho retomado · revisão 12.',{exact:true}).waitFor();
  assert.equal(await title.inputValue(),'Avaliação local');
  assert.match(await list.getByRole('listitem').first().innerText(),/mat-02/);
  const values=await page.evaluate(()=>Object.fromEntries(Object.entries(sessionStorage)));
  const pointer=JSON.parse(values['salta.q3.fixture.current-ref.v1']);
  assert.deepEqual(Object.keys(pointer).sort(),['id','tag']);assert.match(pointer.id,/^draft-/);
  assert.equal(JSON.stringify(values).includes('Avaliação'),false);
  const other=await browser.newPage();await other.goto(f.origin+fixturePath);
  await other.getByRole('button',{name:'Criar rascunho'}).waitFor();
  const otherStatus=await other.evaluate(async id=>{
    const r=await fetch('/__q2/draft-read',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({id})});
    return r.status;
  },pointer.id);
  assert.equal(otherStatus,404);await other.close();
  await page.setViewportSize({width:360,height:850});
  assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
  if(screenshots)await page.screenshot({path:join(screenshots,name+'-draft-mobile.png'),fullPage:true,animations:'disabled'});
  // A second authorized writer for the same scoped draft commits before this screen updates.
  const latest=await page.evaluate(async id=>{
    const changed=await fetch('/__q2/draft-apply',{method:'POST',headers:{'Content-Type':'application/json'},
      body:JSON.stringify({id,expectedRevision:12,requestId:'fixture-second-edit',command:{type:'title',title:'Alteração já confirmada'}})});
    return changed.status;
  },pointer.id);
  assert.equal(latest,200);
  await title.fill('Edição local conflitante');await title.press('Enter');
  await page.getByText('A alteração não foi salva. Recarregue o estado para resolver o conflito.',{exact:true}).waitFor();
  assert.equal(await title.inputValue(),'Edição local conflitante');
  await draft.getByRole('button',{name:'Descartar edição local e recarregar'}).click();
  await page.getByText('Estado salvo carregado. A edição local foi descartada.',{exact:true}).waitFor();
  assert.equal(await title.inputValue(),'Alteração já confirmada');
  await page.getByRole('button',{name:'Selecionar mat-03'}).click();
  f.hold('mat-03');await draft.getByRole('button',{name:'Adicionar selecionadas ao rascunho'}).click();
  await page.getByText('Uma revisão ficou indisponível. A seleção não foi descartada.').waitFor();
  await page.getByRole('button',{name:'Remover mat-03',exact:true}).waitFor();
  await draft.getByRole('button',{name:'Descartar edição local e recarregar'}).click();
  await page.getByText('Revisão indisponível.',{exact:true}).waitFor();
  assert.equal(await list.getByRole('listitem').count(),2);
  // Hold the first acknowledge after SQLite accepts the title, type a newer
  // change without blur, then ensure the older response cannot erase it.
  let releaseAck;
  const delay=new Promise(resolve=>{releaseAck=resolve;});
  const holdAck=async route=>{
    if(route.request().postDataJSON()?.command?.title==='Título intermediário'){
      const ack=await route.fetch();await delay;await route.fulfill({response:ack});
    }else await route.continue();
  };
  await page.route('**/__q2/draft-apply',holdAck);
  await title.fill('Título intermediário');await title.press('Enter');
  await page.getByText('Salvando rascunho…',{exact:true}).waitFor();
  await title.fill('Título mais recente');
  assert.equal(await warnNow(),true);
  releaseAck();
  await saved(15);
  assert.equal(await title.inputValue(),'Título mais recente');
  assert.equal(await warnNow(),false);
  await page.unroute('**/__q2/draft-apply',holdAck);
  const search=page.getByRole('form',{name:'Pesquisar questões'});
  f.expire();await search.getByRole('button',{name:'Buscar',exact:true}).click();
  await page.getByText('Rascunho oculto: sessão encerrada.').waitFor();
  assert.equal(await page.evaluate(()=>sessionStorage.length),0);
  assert.equal(await title.count(),0);
  assert.deepEqual(pageErrors,[]);
  assert.equal(requests.some(u=>!u.startsWith(f.origin+'/__q2/')),false);
 }finally{await browser?.close();await f.close();}
});

for(const name of names)test('private authored form, exact attachment and pinned revision in '+name,async()=>{
 const f=await startFixture();let browser;
 try{
  const executablePath=name==='chromium'?process.env.SALTA_CHROMIUM_PATH:undefined;
  browser=await pw[name].launch({headless:true,...(executablePath?{executablePath}:{})});
  const page=await browser.newPage({viewport:{width:1240,height:920},reducedMotion:'reduce'});
  const bodies=[],pageErrors=[],requests=[];
  page.on('pageerror',e=>pageErrors.push(String(e)));
  page.on('request',r=>{requests.push(r.url());if(r.url().endsWith('/author-create'))bodies.push(r.postDataJSON());});
  await page.goto(f.origin+fixturePath);
  const draft=page.getByRole('region',{name:'Rascunho de avaliação'});
  await draft.getByRole('button',{name:'Criar rascunho',exact:true}).click();
  await page.getByText('Salvo · revisão 1.',{exact:true}).waitFor();
  await page.getByRole('button',{name:'Selecionar mat-01',exact:true}).click();
  await draft.getByRole('button',{name:'Adicionar selecionadas ao rascunho',exact:true}).click();
  await page.getByText('Salvo · revisão 2.',{exact:true}).waitFor();
  const author=page.getByRole('region',{name:'Questões autorais'});
  await author.getByRole('button',{name:'Nova questão autoral',exact:true}).click();
  await author.getByLabel('Título da questão autoral').fill('Autoral original');
  await author.getByLabel('Enunciado da questão autoral').fill('Compare os termos.');
  await author.getByLabel('Expressão matemática opcional').fill('x<y>0');
  await author.getByLabel('Alternativa 1',{exact:true}).fill('Primeira');
  await author.getByLabel('Alternativa 2',{exact:true}).fill('Segunda');
  await author.getByRole('button',{name:'Adicionar alternativa',exact:true}).click();
  assert.equal(await page.locator(':focus').getAttribute('id'),'q3-author-option-opt-3');
  await author.getByLabel('Alternativa 3',{exact:true}).fill('Terceira');
  await author.getByRole('button',{name:'Salvar questão autoral',exact:true}).click();
  await page.getByText('Escolha a alternativa correta.',{exact:true}).waitFor();
  assert.equal(bodies.length,0);
  await author.getByRole('radio',{name:'Correta para alternativa 2'}).check();
  f.loseNextAuthorReceipt();
  await author.getByRole('button',{name:'Salvar questão autoral',exact:true}).click();
  await page.getByText('Não foi possível confirmar a autoria. A edição está mantida para tentar a mesma gravação.',{exact:true}).waitFor();
  assert.equal(await page.locator(':focus').getAttribute('id'),'q3-author-retry');
  assert.equal(await author.getByLabel('Título da questão autoral').inputValue(),'Autoral original');
  await author.getByRole('button',{name:'Tentar a mesma autoria',exact:true}).click();
  await page.getByText('Autoria salva · revisão 1.',{exact:true}).waitFor();
  assert.equal(bodies.length,2);assert.deepEqual(bodies[0],bodies[1]);
  assert.equal(await page.locator(':focus').getAttribute('id'),'q3-author-pick');
  await author.getByLabel('Posição no rascunho').fill('1');
  await author.getByRole('button',{name:'Anexar esta revisão',exact:true}).click();
  await page.getByText('Revisão 1 anexada ao rascunho.',{exact:true}).waitFor();
  assert.equal(await page.locator(':focus').getAttribute('id'),'q3-author-pick');
  const slots=draft.getByRole('list',{name:'Ordem no rascunho'});
  await slots.getByText(/Autoral original · authored-/).waitFor();
  assert.match(await slots.getByRole('listitem').first().innerText(),/Autoral original.*revisão 1/s);
  await author.getByRole('button',{name:'Abrir revisão',exact:true}).click();
  await page.getByText('Revisão autoral 1 aberta.',{exact:true}).waitFor();
  assert.equal(await author.getByLabel('Expressão matemática opcional').inputValue(),'x < y > 0');
  assert.equal(await author.getByRole('radio',{name:'Correta para alternativa 2'}).isChecked(),true);
  await author.getByLabel('Título da questão autoral').fill('Autoral revisada');
  await author.getByRole('radio',{name:'Correta para alternativa 1'}).check();
  await author.getByRole('button',{name:'Salvar questão autoral',exact:true}).click();
  await page.getByText('Autoria salva · revisão 2.',{exact:true}).waitFor();
  await page.getByText('No rascunho: revisão 1. Editar aqui não troca a revisão anexada.',{exact:true}).waitFor();
  assert.equal(await author.getByRole('button',{name:'Anexar esta revisão',exact:true}).isDisabled(),true);
  assert.match(await slots.getByRole('listitem').first().innerText(),/Autoral original.*revisão 1/s);
  await author.getByRole('button',{name:'Nova questão autoral',exact:true}).click();
  await author.getByLabel('Título da questão autoral').fill('Desconto discursivo');
  await author.getByLabel('Enunciado da questão autoral').fill('Justifique o cálculo.');
  await author.getByLabel('Expressão matemática opcional').fill('20%');
  await author.getByLabel('Tipo da questão autoral').selectOption('discursive');
  await author.getByLabel('Espaço para resposta').selectOption('open');
  await author.getByRole('button',{name:'Salvar questão autoral',exact:true}).click();
  await page.getByText('Informe a resposta esperada ou ao menos um critério.',{exact:true}).waitFor();
  await author.getByLabel('Critérios (um por linha)').fill('Explica a porcentagem.');
  await author.getByRole('button',{name:'Salvar questão autoral',exact:true}).click();
  await page.getByText('Autoria salva · revisão 1.',{exact:true}).waitFor();
  await author.getByLabel('Posição no rascunho').fill('3');
  await author.getByRole('button',{name:'Anexar esta revisão',exact:true}).click();
  await page.getByText('Revisão 1 anexada ao rascunho.',{exact:true}).waitFor();
  assert.equal(await slots.getByRole('listitem').count(),3);
  if(screenshots)await page.screenshot({path:join(screenshots,name+'-author-desktop.png'),fullPage:true,animations:'disabled'});
  await page.reload();
  await page.getByText('Rascunho retomado · revisão 4.',{exact:true}).waitFor();
  await slots.getByText(/Autoral original · authored-/).waitFor();
  await slots.getByText(/Desconto discursivo · authored-/).waitFor();
  assert.equal(await slots.getByText(/Autoral revisada/).count(),0);
  const values=await page.evaluate(()=>JSON.stringify(Object.fromEntries(Object.entries(sessionStorage))));
  assert.equal(/Justifique|Segunda|Explica|Autoral/.test(values),false);
  await page.setViewportSize({width:360,height:850});
  assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
  await author.getByLabel('Revisão autoral').selectOption({label:'Autoral revisada · revisão 2'});
  await author.getByRole('button',{name:'Abrir revisão',exact:true}).click();
  await page.getByText('Revisão autoral 2 aberta.',{exact:true}).waitFor();
  await author.locator('#q3-author-status').evaluate(e=>{e.style.filter='grayscale(1)';});
  assert.match(await author.locator('#q3-author-status use').getAttribute('href'),/v2-check-circle$/);
  if(screenshots)await page.screenshot({path:join(screenshots,name+'-author-mobile.png'),fullPage:true,animations:'disabled'});
  // Load a discursive record after an objective one, then change kind.
  await author.getByLabel('Revisão autoral').selectOption({label:'Desconto discursivo · revisão 1'});
  await author.getByRole('button',{name:'Abrir revisão',exact:true}).click();
  await page.getByText('Revisão autoral 1 aberta.',{exact:true}).waitFor();
  assert.equal(await author.getByLabel('Critérios (um por linha)').inputValue(),'Explica a porcentagem.');
  await author.getByLabel('Tipo da questão autoral').selectOption('multiple_choice');
  for(const n of [1,2]){
    assert.equal(await author.getByLabel('Alternativa '+n,{exact:true}).inputValue(),'');
    assert.equal(await author.getByRole('radio',{name:'Correta para alternativa '+n}).isChecked(),false);
  }
  assert.equal(await author.getByRole('radio').count(),2);
  // Load a new objective record after a discursive one, with explicit discard.
  await author.getByLabel('Revisão autoral').selectOption({label:'Autoral revisada · revisão 2'});
  await author.getByRole('button',{name:'Descartar edição e abrir revisão',exact:true}).click();
  await page.getByText('Revisão autoral 2 aberta.',{exact:true}).waitFor();
  await author.getByLabel('Tipo da questão autoral').selectOption('discursive');
  assert.equal(await author.getByLabel('Resposta esperada').inputValue(),'');
  assert.equal(await author.getByLabel('Critérios (um por linha)').inputValue(),'');
  assert.equal(await author.getByLabel('Espaço para resposta').inputValue(),'lines');
  assert.equal(await author.getByLabel('Quantidade de linhas ou quadros').inputValue(),'4');
  assert.deepEqual(pageErrors,[]);
  assert.equal(requests.some(u=>!u.startsWith(f.origin+'/__q2/')),false);
 }finally{await browser?.close();await f.close();}
});

for(const name of names)test('explicit local A/B/C logical preview, impediment labels and invalidation in '+name,async()=>{
 const f=await startFixture();let browser;
 try{
  const executablePath=name==='chromium'?process.env.SALTA_CHROMIUM_PATH:undefined;
  browser=await pw[name].launch({headless:true,...(executablePath?{executablePath}:{})});
  const page=await browser.newPage({viewport:{width:1240,height:920},reducedMotion:'reduce'});
  const requests=[],pageErrors=[],previewBodies=[];
  page.on('pageerror',e=>pageErrors.push(String(e)));
  page.on('request',r=>{requests.push(r.url());if(r.url().endsWith('/version-preview'))previewBodies.push(r.postDataJSON());});
  await page.goto(f.origin+fixturePath);
  const draft=page.getByRole('region',{name:'Rascunho de avaliação'});
  await draft.getByRole('button',{name:'Criar rascunho',exact:true}).click();
  await page.getByText('Salvo · revisão 1.',{exact:true}).waitFor();
  await page.getByRole('button',{name:'Selecionar mat-01',exact:true}).click();
  await draft.getByRole('button',{name:'Adicionar selecionadas ao rascunho',exact:true}).click();
  await page.getByText('Salvo · revisão 2.',{exact:true}).waitFor();
  // Use the real authorized fixture author/create and draft/apply paths to seed
  // this focused preview journey; the preceding tests cover the actual editor.
  const snapshot=await page.evaluate(async()=>{
    const ref=JSON.parse(sessionStorage.getItem('salta.q3.fixture.current-ref.v1'));
    const post=async(route,data)=>{
      const r=await fetch('/__q2/'+route,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(data)});
      if(!r.ok)throw Error(route+' '+r.status);
      return r.json();
    };
    const a=await post('author-create',{draftId:ref.id,expectedDraftRevision:2,requestId:'variant-question',form:{
      title:'Autoral para versões',stem:'Escolha a opção.',math:'',kind:'multiple_choice',
      options:[{id:'opt-1',label:'Primeira'},{id:'opt-2',label:'Segunda'}],correct:'opt-2'
    }});
    return (await post('draft-apply',{id:ref.id,expectedRevision:2,requestId:'variant-pin',command:{type:'add',
      refs:[{sourceKind:'authored',id:a.receipt.id,revision:a.receipt.revision}]}})).draft;
  });
  await page.reload();await page.getByText('Rascunho retomado · revisão 3.',{exact:true}).waitFor();
  const panel=page.getByRole('region',{name:'Prévia lógica das versões'});
  const simulate=panel.getByRole('button',{name:'Simular versões',exact:true});
  await simulate.click();await page.getByText('Informe a semente e escolha a estratégia de cada versão.',{exact:true}).waitFor();
  assert.equal(previewBodies.length,0);
  await panel.getByLabel('Semente da simulação').fill('fixture-mixed-versions');
  for(const [letter,mode] of [['A','original'],['B','questions'],['C','alternatives']])
    await panel.getByLabel('Estratégia da versão '+letter).selectOption(mode);
  let unblock;
  const held=new Promise(resolve=>{unblock=resolve;});
  const delayPreview=async route=>{
    if(route.request().postDataJSON()?.seed==='teste atrasado'){
      const reply=await route.fetch();await held;await route.fulfill({response:reply});
    }else await route.continue();
  };
  await page.route('**/__q2/version-preview',delayPreview);
  await panel.getByLabel('Semente da simulação').fill('teste atrasado');
  await simulate.click();
  await page.getByText('Simulando a revisão confirmada…',{exact:true}).waitFor();
  await panel.getByLabel('Semente da simulação').fill('fixture-mixed-versions');
  const oldResponse=page.waitForResponse(r=>r.url().endsWith('/version-preview')&&r.request().postDataJSON()?.seed==='teste atrasado');
  unblock();await oldResponse;
  await page.getByText('Configuração alterada. Simule novamente para ver as versões.',{exact:true}).waitFor();
  assert.equal(await panel.getByRole('button',{name:'Ver versão A',exact:true}).count(),0);
  await page.unroute('**/__q2/version-preview',delayPreview);
  const catalogField=page.getByRole('form',{name:'Pesquisar questões'}).getByLabel('Termo de busca');
  let releaseGeneration;
  const holdGeneration=new Promise(resolve=>{releaseGeneration=resolve;});
  const delaySuccess=async route=>{
    const reply=await route.fetch();await holdGeneration;await route.fulfill({response:reply});
  };
  await page.route('**/__q2/version-preview',delaySuccess);
  await simulate.focus();await page.keyboard.press('Enter');
  await page.getByText('Simulando a revisão confirmada…',{exact:true}).waitFor();
  await catalogField.focus();releaseGeneration();
  await page.getByText('Simulação pronta. Escolha A, B ou C para ver a ordem.',{exact:true}).waitFor();
  assert.equal(await page.locator(':focus').getAttribute('id'),'q2-input-term');
  await page.unroute('**/__q2/version-preview',delaySuccess);
  assert.equal(await panel.getByRole('list',{name:'Ordem lógica da versão selecionada'}).count(),0);
  for(const l of ['A','B','C'])assert.equal(await panel.getByRole('button',{name:'Ver versão '+l,exact:true}).getAttribute('aria-pressed'),'false');
  const incompatibility='Impedimento lógico: formatos diferentes por posição. O manifesto físico não foi verificado.';
  await panel.getByText(incompatibility,{exact:true}).waitFor();
  assert.equal(previewBodies.length,2);assert.equal(Object.hasOwn(previewBodies[1],'includeKeys'),false);
  assert.equal(previewBodies[1].expectedRevision,3);
  const rows=panel.getByRole('list',{name:'Ordem lógica da versão selecionada'});
  async function open(letter){
    await panel.getByRole('button',{name:'Ver versão '+letter,exact:true}).focus();
    await page.keyboard.press('Enter');
    await panel.getByRole('heading',{name:'Versão '+letter+' · ordem lógica',exact:true}).waitFor();
    assert.equal(await page.locator(':focus').getAttribute('id'),'q3-version-result-title');
    return rows.getByRole('listitem').allTextContents();
  }
  let releaseLetter, firstRead=true;
  const holdLetter=new Promise(resolve=>{releaseLetter=resolve;});
  const delayLetter=async route=>{
    if(firstRead){firstRead=false;const reply=await route.fetch();await holdLetter;await route.fulfill({response:reply});}
    else await route.continue();
  };
  await page.route('**/__q2/draft-read',delayLetter);
  await panel.getByRole('button',{name:'Ver versão A',exact:true}).focus();await page.keyboard.press('Enter');
  await page.getByText('Conferindo as referências antes de abrir a versão A…',{exact:true}).waitFor();
  await catalogField.focus();releaseLetter();
  await panel.getByRole('heading',{name:'Versão A · ordem lógica',exact:true}).waitFor();
  assert.equal(await page.locator(':focus').getAttribute('id'),'q2-input-term');
  await page.unroute('**/__q2/draft-read',delayLetter);
  const A=await rows.getByRole('listitem').allTextContents();assert.match(A[0],/Álgebra/);assert.match(A[1],/Autoral para versões/);
  await rows.getByText('Autoral · revisão 1 · 1 ponto',{exact:true}).waitFor();
  const B=await open('B');assert.match(B[0],/Autoral para versões/);assert.match(B[1],/Álgebra/);
  const C=await open('C');assert.match(C[0],/Álgebra/);assert.match(C[1],/Autoral para versões/);
  assert.match(C[1],/a\) opt-2/);
  assert.equal((await panel.innerText()).includes('fixture-resposta-reservada'),false);
  assert.equal((await panel.innerText()).includes('Segunda'),false);
  await panel.getByLabel('Estratégia da versão C').selectOption('both');
  const fullChoice=panel.getByText('Selecionado: Embaralhar questões e alternativas',{exact:true});
  await fullChoice.waitFor();
  const isReadable=()=>fullChoice.evaluate(e=>{
    const grid=e.closest('.q3-version-modes'), cell=e.parentElement;
    const columns=getComputedStyle(grid).gridTemplateColumns.trim().split(/\s+/);
    return columns.length===1&&e.scrollWidth<=e.clientWidth+1&&e.clientWidth<=cell.clientWidth&&e.clientHeight>0;
  });
  assert.equal(await isReadable(),true);
  await simulate.click();await page.getByText('Simulação pronta. Escolha A, B ou C para ver a ordem.',{exact:true}).waitFor();
  await open('C');
  if(screenshots)await page.screenshot({path:join(screenshots,name+'-versions-desktop.png'),fullPage:true,animations:'disabled'});
  await page.setViewportSize({width:360,height:850});
  assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
  assert.equal(await isReadable(),true);
  await panel.locator('#q3-version-gate').evaluate(e=>{e.style.filter='grayscale(1)';});
  assert.match(await panel.locator('#q3-version-gate use').getAttribute('href'),/v2-circle-x$/);
  if(screenshots)await page.screenshot({path:join(screenshots,name+'-versions-mobile.png'),fullPage:true,animations:'disabled'});
  // An ordinary composer edit clears the view before its autosave receipt.
  await draft.getByLabel('Título do rascunho').fill('Alteração após a prévia');
  await page.getByText('A prévia foi fechada porque há alterações no rascunho.',{exact:true}).waitFor();
  assert.equal(await rows.count(),0);
  await page.getByText('Salvo · revisão 4.',{exact:true}).waitFor();
  for(const l of ['A','B','C'])await panel.getByLabel('Estratégia da versão '+l).selectOption('original');
  await simulate.click();
  await panel.getByText('Manifesto físico ainda não verificado. Esta é apenas uma ordem lógica.',{exact:true}).waitFor();
  await open('A');
  await panel.getByLabel('Semente da simulação').fill('Outra semente');
  assert.equal(await rows.count(),0);
  await page.getByText('Configuração alterada. Simule novamente para ver as versões.',{exact:true}).waitFor();
  await simulate.click();await page.getByText('Simulação pronta. Escolha A, B ou C para ver a ordem.',{exact:true}).waitFor();
  f.hold('mat-01');
  await panel.getByRole('button',{name:'Ver versão B',exact:true}).click();
  await panel.getByText('O rascunho ou uma publicação mudou. Retome o estado salvo e simule de novo.',{exact:true}).waitFor();
  assert.equal(await rows.count(),0);
  assert.equal(snapshot.revision,3);
  assert.deepEqual(pageErrors,[]);
  assert.equal(requests.some(u=>!u.startsWith(f.origin+'/__q2/')),false);
 }finally{await browser?.close();await f.close();}
});
