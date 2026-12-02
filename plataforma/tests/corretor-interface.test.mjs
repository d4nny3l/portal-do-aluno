import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const html = readFileSync(new URL("../corretor-v2.html", import.meta.url), "utf8");

test("Corretor: navegação única sem painel de cartões duplicados", () => {
  const tabs = [...html.matchAll(/<button class="tab" data-view="([^"]+)"/g)].map(match => match[1]);
  assert.deepEqual(tabs, ["criar", "corrigir"]);
  const nav=html.match(/<nav class="module-nav"[^>]*>([^]*?)<\/nav>/)?.[1];
  assert.ok(nav);
  assert.equal([...nav.matchAll(/<button\b/g)].length,2);
  assert.doesNotMatch(html, /data-view="cartoes"|id="e2LibraryAccess"/);
  assert.match(html, /<details id="e2Academic" class="e2-group" open><summary>Acadêmico<\/summary>/);
  assert.match(html, /<details id="e2CardSettings" class="e2-group" open><summary>Cartão-resposta<\/summary>/);
  assert.equal([...html.matchAll(/id="(?:preview|savedAssessments|answerKey)"/g)].length,3);
  assert.doesNotMatch(html, /id="dashboard"|data-go="(?:criar|corrigir|cartoes)"/);
  assert.match(html, /class="corretor-card module-view active" id="criar"/);
  assert.match(html, /id="corrigir"/);
  assert.match(html, /id="cartoes"/);
});

test("Corretor: retira mensagens decorativas sem apagar status operacional", () => {
  for (const copy of [
    "Adicione os blocos da prova na ordem original.",
    "Adicione um bloco e gere a prévia quando estiver pronto.",
    "Enquadre a folha inteira.",
    "Imagens e leituras são processadas neste navegador e não são enviadas para armazenamento remoto.",
  ]) assert.equal(html.includes(copy), false, `Texto desnecessário ainda visível: ${copy}`);

  assert.match(html, /id="previewModeLabel" hidden/);
  assert.match(html, /id="buildStatus" class="status corretor-operation-status" role="status" aria-live="polite"/);
  assert.match(html, /id="preview"/);
  assert.match(html, /<input id="read" type="hidden" aria-hidden="true">/);
  assert.doesNotMatch(html, /<button[^>]+id="read"/);
  assert.match(html, /readNormalized\(result\.reading/);
  assert.match(html, /id="printCard"/);
});

test("Corretor E2: nomes acessíveis preservam os rótulos visíveis dos controles", () => {
  const controls = [
    [/<button class="tab" data-view="criar"[^>]*>([^<]+)<\/button>/g, "Criar avaliação"],
    [/<button class="tab" data-view="corrigir"[^>]*>([^<]+)<\/button>/g, "Corrigir cartões"],
    [/<button id="importPhoto" type="button">[^]*?<span>(Importar fotografia)<\/span><\/button>/g, "Importar fotografia"],
    [/<details id="e2Academic"[^>]*>(<summary[^>]*>Acadêmico<\/summary>)/g, "Acadêmico"],
    [/<details id="e2CardSettings"[^>]*>(<summary[^>]*>Cartão-resposta<\/summary>)/g, "Cartão-resposta"],
    [/<summary aria-label="Arquivos técnicos">(Arquivos técnicos)<\/summary>/g, "Arquivos técnicos"],
  ];
  for (const [pattern, label] of controls) {
    const matches = [...html.matchAll(pattern)];
    assert.equal(matches.length, 1, label);
    assert.equal(matches[0][1].replace(/<[^>]+>/g, ""), label);
    const override = matches[0][0].match(/aria-label="([^"]+)"/);
    if (override) assert.ok(override[1].includes(label), label);
    assert.doesNotMatch(matches[0][0], /aria-labelledby=/, label);
  }
  assert.doesNotMatch(html, /aria-label="Exportações técnicas avançadas"/);
});

test("Corretor E2: prévia rolável é uma região nomeada e acessível por Tab", () => {
  assert.equal([...html.matchAll(/<div class="omr-preview" id="preview" tabindex="0" role="region" aria-labelledby="previewTitle"><\/div>/g)].length,1);
  assert.match(html, /<h2 id="previewTitle" tabindex="-1">Pré-visualização do cartão<\/h2>/);
  assert.doesNotMatch(html, /<div class="omr-preview" id="preview"><\/div>/);
});

test("UI-IMPORT-01: botão único, ícone decorativo e seletor nativo no fluxo existente",()=>{
  const buttons=[...html.matchAll(/<button id="importPhoto" type="button">([^]*?)<\/button>/g)];
  assert.equal(buttons.length,1);
  assert.match(buttons[0][1],/<svg aria-hidden="true" focusable="false"/);
  assert.match(buttons[0][1],/<span>Importar fotografia<\/span>/);
  assert.equal([...html.matchAll(/<input id="file" type="file" accept="image\/\*" hidden>/g)].length,1);
  assert.equal(html.split("$('importPhoto').onclick=()=>$('file').click();").length,2);
  assert.equal(html.split("$('file').onchange=async event=>{await loadPhoto(event.target.files[0]);event.target.value='';};").length,2);
  assert.match(html, /id="camera"/);
  assert.match(html, /id="downloadJson"/);
  assert.match(html, /id="download"/);
});
