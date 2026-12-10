export const logo=(name)=>'<svg viewBox="0 0 24 24" class="salta6-icon" aria-hidden="true" focusable="false"><use href="./salta-visual/icons.svg#v2-'+name+'"></use></svg>';
export function markup(host){
 host.id='qapp-root';
 host.innerHTML='<div class="qapp-head"><h2 id="qapp-heading" tabindex="-1">Questões</h2><button type="button" class="qapp-secondary" id="qapp-exit">Voltar às ferramentas</button></div>'+
 '<p class="qapp-status" id="qapp-status" role="status" aria-live="polite">'+logo('clock')+'<span></span></p><label for="qapp-scope">Instituição, turma e período</label><select id="qapp-scope"></select><p id="qapp-selected" class="qapp-help"></p>'+
 '<div class="qapp-lanes"><section class="qapp-panel" aria-labelledby="qapp-catalog"><h3 id="qapp-catalog" tabindex="-1">Catálogo</h3>'+
 '<form id="qapp-search"><label for="qapp-query">Buscar por palavras</label><input id="qapp-query" type="search" maxlength="100"><details id="qapp-filters"><summary>Filtros do catálogo</summary><label for="qapp-filter-id">ID da questão</label><input id="qapp-filter-id" maxlength="64"><label for="qapp-filter-stage">Etapa</label><select id="qapp-filter-stage"><option value="">Todas</option><option value="ef">Ensino Fundamental</option><option value="em">Ensino Médio</option><option value="eja">EJA</option></select><label for="qapp-filter-topic">Tópico</label><input id="qapp-filter-topic" maxlength="64"><label for="qapp-filter-difficulty">Dificuldade</label><select id="qapp-filter-difficulty"><option value="">Todas</option><option value="facil">Fácil</option><option value="media">Média</option><option value="dificil">Difícil</option><option value="avancada">Avançada</option></select><label for="qapp-filter-bncc">Código BNCC</label><input id="qapp-filter-bncc" maxlength="20"></details><button type="submit" class="qapp-primary">'+logo('search')+'Pesquisar</button></form>'+
 '<p id="qapp-search-status" class="qapp-help" role="status"></p><ul id="qapp-results"></ul><button type="button" class="qapp-secondary" id="qapp-next" hidden>Próxima página</button>'+
 '<h3 id="qapp-item" tabindex="-1">Detalhe da questão</h3><div id="qapp-detail"></div><p id="qapp-compatibility" class="qapp-help" role="status" aria-live="polite"></p><button type="button" id="qapp-attach" class="qapp-secondary" hidden>Adicionar ao rascunho</button><div id="qapp-ref-actions" class="qapp-reference-actions" hidden><button type="button" class="qapp-secondary" id="qapp-ref-favorite">Favoritar revisão</button><button type="button" class="qapp-secondary" id="qapp-ref-add">Adicionar à coleção selecionada</button></div></section>'+
 '<section class="qapp-panel" aria-labelledby="qapp-composer"><h3 id="qapp-composer" tabindex="-1">Rascunho de avaliação</h3>'+
 '<section id="qapp-library" class="qapp-library" aria-labelledby="qapp-library-heading" hidden><h4 id="qapp-library-heading" tabindex="-1">Minhas avaliações</h4>'+
 '<form id="qapp-draft-filter"><label for="qapp-draft-query">Filtrar por título</label><input id="qapp-draft-query" type="search" maxlength="100"><label for="qapp-draft-sort">Ordenar avaliações</label><select id="qapp-draft-sort"><option value="recent">Mais recentes</option><option value="title">Título</option></select><button type="submit" class="qapp-secondary">'+logo('search')+'Atualizar lista</button></form>'+
 '<p id="qapp-list-status" class="qapp-status" role="status" aria-live="polite">'+logo('clock')+'<span></span></p><ul id="qapp-draft-list"></ul><button id="qapp-draft-prev" type="button" class="qapp-secondary" hidden>Página anterior de avaliações</button><button id="qapp-draft-next" type="button" class="qapp-secondary" hidden>Próxima página de avaliações</button></section>'+
 '<section id="qapp-references" class="qapp-references" aria-labelledby="qapp-ref-heading" hidden><h4 id="qapp-ref-heading" tabindex="-1">Favoritos e coleções</h4>'+
 '<label for="qapp-ref-select">Referências guardadas</label><select id="qapp-ref-select"></select><p id="qapp-ref-selected" class="qapp-help"></p>'+
 '<form id="qapp-ref-create"><label for="qapp-ref-new">Nova coleção</label><input id="qapp-ref-new" maxlength="120" required><button type="submit" class="qapp-secondary">Criar coleção</button></form>'+
 '<form id="qapp-ref-rename" hidden><label for="qapp-ref-name">Nome da coleção selecionada</label><input id="qapp-ref-name" maxlength="120" required><button type="submit" class="qapp-secondary">Renomear coleção</button></form>'+
 '<p id="qapp-ref-status" class="qapp-status" aria-live="polite" role="status">'+logo('clock')+'<span></span></p><button id="qapp-ref-reload" type="button" class="qapp-secondary">Atualizar referências</button>'+
 '<button id="qapp-ref-retry" type="button" class="qapp-secondary" hidden>Confirmar a mesma mudança</button><ul id="qapp-ref-list"></ul>'+
 '<button id="qapp-ref-prev" type="button" class="qapp-secondary" hidden>Página anterior de referências</button><button id="qapp-ref-next" type="button" class="qapp-secondary" hidden>Próxima página de referências</button></section>'+
 '<section id="qapp-auto" class="qapp-auto" aria-labelledby="qapp-auto-heading" hidden><h4 id="qapp-auto-heading" tabindex="-1">Montagem automática</h4>'+
 '<p id="qapp-auto-help" class="qapp-help">Matemática · questões oficiais verificadas. Abra um rascunho salvo para começar.</p>'+
 '<form id="qapp-auto-form"><label for="qapp-auto-points">Pontos por questão selecionada</label><input id="qapp-auto-points" inputmode="decimal" maxlength="8" value="1" required>'+
 '<div id="qapp-auto-criteria"></div><button type="button" id="qapp-auto-add" class="qapp-secondary">Adicionar critério</button> <button type="submit" class="qapp-primary">Gerar prévia</button></form>'+
 '<p id="qapp-auto-status" class="qapp-status" aria-live="polite" role="status">'+logo('clock')+'<span></span></p>'+
 '<div id="qapp-auto-result" hidden><h5 id="qapp-auto-result-heading" tabindex="-1">Prévia da seleção</h5><ul id="qapp-auto-counts"></ul><ol id="qapp-auto-items"></ol>'+
 '<button type="button" class="qapp-primary" id="qapp-auto-apply" hidden>Aplicar seleção ao rascunho</button></div>'+
 '<button type="button" class="qapp-secondary" id="qapp-auto-retry" hidden>Confirmar a mesma aplicação</button></section>'+
 '<section id="qapp-versions" class="qapp-versions" aria-labelledby="qapp-versions-heading" hidden><h4 id="qapp-versions-heading">Versões A, B e C</h4><p class="qapp-help">Prévia lógica. Não altera o rascunho, não salva versões e não emite prova.</p><div id="qapp-versions-panel"></div></section>'+
 '<section id="qapp-history" class="qapp-history" aria-labelledby="qapp-history-heading" hidden><h4 id="qapp-history-heading">Histórico deste rascunho</h4><div id="qapp-history-panel"></div></section>'+
 '<section id="qapp-author" class="qapp-author" aria-labelledby="qapp-author-heading" hidden><h4 id="qapp-author-heading" tabindex="-1">Questões autorais deste rascunho</h4><div id="qapp-author-panel"></div></section>'+
 '<form id="qapp-create"><label for="qapp-new-title">Título do novo rascunho</label><input id="qapp-new-title" maxlength="120" required><button type="submit" class="qapp-primary">Criar rascunho</button></form>'+
 '<form id="qapp-reopen"><label for="qapp-code-input">Código do rascunho</label><input id="qapp-code-input" maxlength="36" autocomplete="off" required><button class="qapp-secondary">Reabrir rascunho</button></form>'+
 '<p id="qapp-draft-status" class="qapp-status" role="status" aria-live="polite">'+logo('clock')+'<span></span></p><button type="button" class="qapp-secondary" id="qapp-retry" hidden>Confirmar a mesma gravação</button>'+
 '<div id="qapp-draft" hidden><p>Código para reabrir: <output id="qapp-code"></output></p><label for="qapp-title">Título do rascunho</label><input id="qapp-title" maxlength="120">'+
 '<ol id="qapp-slots"></ol><button id="qapp-save" class="qapp-primary" type="button">Salvar rascunho</button><button id="qapp-discard" class="qapp-secondary" type="button" hidden>Recuperar versão salva</button></div></section></div>';
 return id=>host.querySelector('#qapp-'+id);
}
export function make(tag,text,cls){
 const el=document.createElement(tag);if(text!==undefined)el.textContent=text;if(cls)el.className=cls;return el;
}
export function link(host,activate){
 const a=make('a',undefined,'module-card qapp-entry');a.href='#questoes';a.innerHTML='<div class="module-head"><span class="module-icon">'+logo('book-open')+'</span></div><h3>Questões</h3><p>Consulte o catálogo e monte rascunhos de avaliação.</p><span class="module-action">Abrir Questões '+logo('chevron-right')+'</span>';
 a.addEventListener('click',e=>{e.preventDefault();activate();});
 host.append(a);return a;
}

export function spellStatus(n,text){
 const symbol=/^(Salvo|Versão|Acesso confirmado|Rascunhos encontrados|Referência guardada|Coleção criada|Coleção atualizada|Referência removida|Seleção aplicada|Questão autoral salva|Revisão aberta)/u.test(text)?'check-circle':
  /^(Conflito|Não foi|Gravação não|O servidor|Uma revisão|Informe|Lista mudou|Não deu|Conflito nas referências|Não foi|Seleção incompleta|Prévia expirada)/u.test(text)?'circle-x':'clock';
 n.querySelector('use').setAttribute('href','./salta-visual/icons.svg#v2-'+symbol);
 n.querySelector('span').textContent=text;
}
export function focusIn(n){
 n.focus({preventScroll:true});
 if(document.activeElement!==n)return;
 const bar=document.querySelector('.teacher-shell-topbar')?.getBoundingClientRect(),r=n.getBoundingClientRect();
 const safeTop=Math.max(12,bar&&bar.top<12&&bar.bottom>0?bar.bottom+12:12);
 if(r.top<safeTop||r.bottom>innerHeight-12)window.scrollBy({top:r.top-safeTop,behavior:'instant'});
}
export function focusLease(trigger){
 if(!trigger||document.activeElement!==trigger)return {owns:()=>false,close(){}};
 let owns=true;
 const seen=e=>{if(e.target!==trigger&&e.target!==document.body)owns=false;};
 const point=e=>{if(!trigger.contains(e.target))owns=false;};
 const key=e=>{if(e.key==='Tab')owns=false;};
 document.addEventListener('focusin',seen,true);document.addEventListener('pointerdown',point,true);document.addEventListener('keydown',key,true);
 return {owns:()=>owns&&[trigger,document.body].includes(document.activeElement),close(){
  document.removeEventListener('focusin',seen,true);document.removeEventListener('pointerdown',point,true);document.removeEventListener('keydown',key,true);
 }};
}
