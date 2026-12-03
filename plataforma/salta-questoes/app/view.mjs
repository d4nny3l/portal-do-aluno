export const logo=(name)=>'<svg viewBox="0 0 24 24" class="salta6-icon" aria-hidden="true" focusable="false"><use href="./salta-visual/icons.svg#v2-'+name+'"></use></svg>';
export function markup(host){
 host.innerHTML='<div class="qapp-head"><h2 id="qapp-heading" tabindex="-1">Questões</h2><button type="button" class="qapp-secondary" id="qapp-exit">Voltar às ferramentas</button></div>'+
 '<p class="qapp-status" id="qapp-status" role="status"></p><label for="qapp-scope">Instituição, turma e período</label><select id="qapp-scope"></select><p id="qapp-selected" class="qapp-help"></p>'+
 '<div class="qapp-lanes"><section class="qapp-panel" aria-labelledby="qapp-catalog"><h3 id="qapp-catalog" tabindex="-1">Catálogo</h3>'+
 '<form id="qapp-search"><label for="qapp-query">Buscar por palavras</label><input id="qapp-query" type="search" maxlength="100"><button type="submit" class="qapp-primary">'+logo('search')+'Pesquisar</button></form>'+
 '<p id="qapp-search-status" class="qapp-help" role="status"></p><ul id="qapp-results"></ul><button type="button" class="qapp-secondary" id="qapp-next" hidden>Próxima página</button>'+
 '<h3 id="qapp-item" tabindex="-1">Detalhe da questão</h3><div id="qapp-detail"></div><p id="qapp-compatibility" class="qapp-help"></p><button type="button" id="qapp-attach" class="qapp-secondary" hidden>Adicionar ao rascunho</button></section>'+
 '<section class="qapp-panel" aria-labelledby="qapp-composer"><h3 id="qapp-composer" tabindex="-1">Rascunho de avaliação</h3>'+
 '<form id="qapp-create"><label for="qapp-new-title">Título do novo rascunho</label><input id="qapp-new-title" maxlength="120" required><button type="submit" class="qapp-primary">Criar rascunho</button></form>'+
 '<form id="qapp-reopen"><label for="qapp-code-input">Código do rascunho</label><input id="qapp-code-input" maxlength="36" autocomplete="off" required><button class="qapp-secondary">Reabrir rascunho</button></form>'+
 '<p id="qapp-draft-status" class="qapp-status" role="status"></p><button type="button" class="qapp-secondary" id="qapp-retry" hidden>Confirmar a mesma gravação</button>'+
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
