// Execute com Playwright local; D36_BROWSER_PACKAGES pode apontar para uma instalação isolada.
const { resolve } = require('node:path');
const pacotes = process.env.D36_BROWSER_PACKAGES;
const { createRequire } = require('node:module');
const pacote = pacotes ? createRequire(resolve(pacotes, '..', 'package.json')) : require;
const { chromium, webkit } = pacote('playwright');
const { createServer } = require('node:http');
const { readFileSync } = require('node:fs');
const assert = require('node:assert/strict');
const paths = ['/plataforma/diario-v2/previa-conciliacao.css','/plataforma/diario-v2/previa-conciliacao.mjs','/plataforma/diario-v2/conciliacao.mjs'];
const fixture = `<!doctype html><html lang="pt-BR"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><link rel="stylesheet" href="${paths[0]}"><title>Ensaio D36</title><main id="host"></main><script type="module">
 import { montarPainelPrevia } from '${paths[1]}';
 const escopo={contaId:'docente-a',contextoSessao:'sessao-ficticia',instituicaoId:'instituicao-a',turmaId:'turma-a',espacoId:'espaco-a',componenteId:'mat'};
 const dados={escopo,revisao:'r1',turmaNome:'Turma sintética',estudantes:[{id:'1',nome:'Lia Fictícia',instituicaoId:'instituicao-a',turmaId:'turma-a'},{id:'2',nome:'José Fictício',instituicaoId:'instituicao-a',turmaId:'turma-a'},{id:'3',nome:'José Fictício',instituicaoId:'instituicao-a',turmaId:'turma-a'},{id:'4',nome:'Aluna Sem Correspondência',instituicaoId:'instituicao-a',turmaId:'turma-a'}]};
 const painel=montarPainelPrevia(document.querySelector('#host'),'previa');
 window.carregar=()=>{window.entregarAtual=painel.mudarContexto(escopo);return window.entregarAtual(dados);}; window.repetir=()=>window.entregarAtual(dados); window.prepararA=()=>{window.atrasada=painel.mudarContexto(escopo);}; window.entregarAtrasada=()=>window.atrasada(dados);
 window.trocar=()=>painel.mudarContexto({...escopo,turmaId:'turma-b'})(dados);
 window.trocarEscopo=(campo)=>painel.mudarContexto({...escopo,[campo]:'outro'})(dados);
 window.sair=()=>painel.esquecer();
 </script></html>`;
const server = createServer((request,response)=>{
 const url=new URL(request.url,'http://localhost');
 const mime=url.pathname==='/'?'text/html':url.pathname.endsWith('.css')?'text/css':'text/javascript';
 response.setHeader('Content-Type',mime);
 if(url.pathname==='/')return response.end(fixture);
 if(paths.includes(url.pathname))return response.end(readFileSync(process.cwd()+url.pathname));
 response.statusCode=404;response.end();
});
(async()=>{
 await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
 const base='http://127.0.0.1:'+server.address().port;
 const motores = (process.env.D36_BROWSER_ENGINES || 'chromium').split(',');
 for (const motor of motores) {
 const runtime = { chromium, webkit }[motor];
 if (!runtime) throw new Error('Motor desconhecido: '+motor);
 const args={headless:true};
 if (process.env.D36_USE_PACKAGED_CHROMIUM==='1' && motor==='chromium') {
  const bin = pacote('@sparticuz/chromium').default;
  args.executablePath=await bin.executablePath();
  args.args=bin.args;
 }
 const browser=await runtime.launch(args);
 try {
   for(const width of [320,390,768,1440]){
    const page=await browser.newPage({viewport:{width,height:850}});
    const net=[]; const errors=[];
    page.on('request',r=>net.push([r.method(),r.url()]));
    page.on('pageerror',e=>errors.push(e.message));
    await page.route('**/*',r=>r.request().url().startsWith(base+'/') ? r.continue() : r.abort());
    await page.goto(base+'/');
    await page.waitForFunction(()=>Boolean(window.carregar));
    const textarea=page.getByRole('textbox',{name:'Lista oficial'});
    for (const campo of ['espacoId','componenteId']) {
      assert.equal(await page.evaluate(campo=>window.trocarEscopo(campo),campo),false);
      assert.equal(await textarea.count(),0);
    }
    const aviso=page.getByRole('status');
    assert.equal(await textarea.count(),0);
    assert.match(await aviso.innerText(),/indisponível/u);
    assert.equal(await page.evaluate(()=>window.carregar()),true);
    await page.keyboard.press('Tab');
    assert.equal(await textarea.evaluate(e=>document.activeElement===e),true);
    await page.keyboard.insertText('Matrícula\tNome do Discente\n001\tLia Fictícia\n002\tJosé Fictício\n003\tPessoa Nova');
    assert.equal(await page.evaluate(()=>window.repetir()),false);
    assert.match(await textarea.inputValue(),/Lia Fictícia/u);
    await page.keyboard.press('Tab');
    const revisar=page.getByRole('button',{name:'Conferir lista'});
    assert.equal(await revisar.evaluate(e=>document.activeElement===e),true);
    assert.equal(await revisar.evaluate(e=>getComputedStyle(e).outlineStyle),'solid');
    await page.keyboard.press('Enter');
    assert.match(await aviso.innerText(),/Nenhum vínculo/u);
    const body=await page.locator('body').innerText();
    for(const s of ['Cabeçalho (não é estudante)','Correspondência sugerida','Revisão necessária','possível novo estudante','Cadastros sem correspondência'])assert.ok(body.includes(s));
    assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=window.innerWidth),true);
    assert.equal(await page.getByRole('button',{name:/salvar|aplicar|publicar/i}).count(),0);
    assert.equal(await revisar.evaluate(e=>getComputedStyle(e).borderRadius),'11px');
    assert.equal(await page.getByRole('region',{name:'Prévia de conciliação'}).evaluate(e=>getComputedStyle(e).borderRadius),'14px');
    if(width===390 && process.env.D36_BROWSER_SCREENSHOT && motor==='chromium')await page.screenshot({path:process.env.D36_BROWSER_SCREENSHOT,fullPage:true});
    await page.keyboard.press('Tab');
    await page.keyboard.press('Enter');
    assert.equal(await textarea.inputValue(),'');
    assert.equal(await textarea.evaluate(e=>document.activeElement===e),true);
    await textarea.fill('01;0005;Lia Luz');
    await revisar.click();
    assert.equal(await page.getByText('Linha 1: Linha inválida').count(),1);
    assert.equal(await page.getByText('Cadastros sem correspondência nesta lista').count(),0);
    assert.equal(await page.evaluate(()=>window.trocar()),false);
    assert.equal(await textarea.count(),0);
    assert.equal(await page.getByText('Aluna Sem Correspondência').count(),0);
    assert.equal(await page.evaluate(()=>window.carregar()),true);
    assert.equal(await textarea.inputValue(),'');
    await page.evaluate(()=>window.prepararA());
    assert.equal(await page.evaluate(()=>window.trocar()),false);
    assert.equal(await page.evaluate(()=>window.carregar()),true);
    await textarea.fill('Texto preservado no contexto novo');
    assert.equal(await page.evaluate(()=>window.entregarAtrasada()),false);
    assert.equal(await textarea.inputValue(),'Texto preservado no contexto novo');
    await page.evaluate(()=>window.prepararA());
    await page.evaluate(()=>window.sair());
    assert.equal(await page.evaluate(()=>window.entregarAtrasada()),false);
    assert.equal(await textarea.count(),0);
    assert.deepEqual(net.map(([method,url])=>method+' '+url).sort(), ['/', ...paths].map(p=>'GET '+base+p).sort());
    assert.deepEqual(errors,[]);
    await page.close();
    console.log(motor+' '+width+'px: teclado, foco visível, alertas, troca de turma e logout, sem overflow ou requisições de dados: PASS');
   }
 } finally {await browser.close();}
 }
 server.close();
})().catch(error=>{console.error(error);server.close();process.exitCode=1});
