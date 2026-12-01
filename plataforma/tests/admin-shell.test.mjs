import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { activeAdminModule, ADMIN_MODULES, renderAdminShell, mountAdminShell } from "../admin-shell.mjs";

test("menu central lista rotas administrativas com labels e grupos únicos", () => {
  assert.equal(ADMIN_MODULES.length, 8);
  assert.equal(new Set(ADMIN_MODULES.map(item => item.id)).size, ADMIN_MODULES.length);
  assert.deepEqual([...new Set(ADMIN_MODULES.map(item => item.group))], ["Menu principal", "Ferramentas acadêmicas", "Projetos e eventos"]);
  assert.ok(ADMIN_MODULES.every(item => item.href && item.icon && item.label));
});

test("resolve módulo ativo nas rotas profundas e na Mostra em modo administrativo", () => {
  assert.equal(activeAdminModule("/plataforma/professor.html"), "home");
  assert.equal(activeAdminModule("/plataforma/estatistica-individual.html"), "reports");
  assert.equal(activeAdminModule("/plataforma/estatistica-turma.html"), "reports");
  assert.equal(activeAdminModule("/plataforma/estatistica-acessos.html"), "reports");
  assert.equal(activeAdminModule("/plataforma/festival-consciencia-negra-admin.html"), "festival");
  assert.equal(activeAdminModule("/mostra-cultural.html", "?admin=1"), "show");
});

test("renderiza um único estado ativo e mantém o caminho de retorno correto", () => {
  const markup = renderAdminShell({ pathname: "/plataforma/estatistica-turma.html", active: "reports", platformHref: "./" });
  assert.equal((markup.match(/aria-current="page"/g) || []).length, 1);
  assert.match(markup, /href="\.\/professor\.html#inicio"/);
  assert.match(markup, /id="teacherShellToggle"[^>]+aria-controls="teacherShellSidebar"/);
  assert.match(markup, /id="teacherShellOverlay"/);
  assert.doesNotMatch(markup, /Sessão administrativa protegida/);
});

test("páginas textuais administrativas usam o shell central sem cópia do menu", async () => {
  const files = ["professor.html", "corretor-v2.html", "estatistica.html", "estatistica-individual.html", "estatistica-turma.html", "estatistica-acessos.html", "mensagens.html", "fechamento-bimestre.html", "festival-consciencia-negra-admin.html"];
  for (const file of files) {
    const source = await readFile(new URL(`../${file}`, import.meta.url), "utf8");
    assert.match(source, file.includes("corretor-v2") ? /admin-shell\.mjs\?v=20261115assess2/ : /admin-shell\.mjs\?v=20261129brand-bbcfd862/, file);
    assert.doesNotMatch(source, /<aside class="teacher-shell-sidebar"/, file);
  }
  const mostra = await readFile(new URL("../../mostra-cultural.html", import.meta.url), "utf8");
  assert.match(mostra, /admin-shell\.mjs\?v=20261129brand-bbcfd862/);
});

test("formulário do Corretor esconde controles que não se aplicam ao modo escolhido", async () => {
  const source = await readFile(new URL("../corretor-v2.html", import.meta.url), "utf8");
  assert.match(source, /data-field-group="embedded"/);
  assert.match(source, /data-field-group="identity-code"/);
  assert.doesNotMatch(source, /id="cduPosition"/);
  assert.match(source, /id="cardLimitStatus"/);
  assert.match(source, /CDU: sem leitura automática/);
  assert.doesNotMatch(source, /id="assessmentValue"/);
  assert.equal((source.match(/id="sectionManager"/g) || []).length, 1);
  assert.equal((source.match(/id="studentCodeBatch"/g) || []).length, 1);
  assert.equal((source.match(/id="printBatch"/g) || []).length, 1);
  assert.match(source, /id="printCard"[^>]*class="button-primary"/);
  assert.doesNotMatch(source, /data-view="(?:minhas|revisoes|modelos|cabecalhos|analise)"/);
  assert.match(source, /<summary aria-label="Arquivos técnicos">Arquivos técnicos<\/summary>/);
});


test("retorno à plataforma preserva o subdiretório do GitHub Pages nas duas profundidades", async () => {
  assert.match(renderAdminShell(), /class="teacher-shell-home" href="\.\/"/);
  globalThis.location = { pathname: "/portal-do-aluno/mostra-cultural.html", search: "?admin=1" };
  try {
    const rootShell = await import("../admin-shell.mjs?root-route");
    const markup = rootShell.renderAdminShell();
    assert.match(markup, /class="teacher-shell-home" href="\.\/plataforma\/"/);
    assert.match(markup, /href="\.\/plataforma\/diario-teste\.html"/);
    assert.equal((markup.match(/aria-current="page"/g) || []).length, 1);
  } finally {
    delete globalThis.location;
  }
});

test("integração preserva a saída da Central de avisos e o retorno público da Mostra", async () => {
  const notices = await readFile(new URL("../mensagens.html", import.meta.url), "utf8");
  assert.equal((notices.match(/id="logoutButton"/g) || []).length, 1);
  const show = await readFile(new URL("../../mostra-cultural.html", import.meta.url), "utf8");
  assert.match(show, /<header class="topbar">[\s\S]*?href="\.\/plataforma\/"[\s\S]*?Plataforma principal[\s\S]*?<\/header>/);
});

test("sidebar móvel fechada é inerte e reabre corretamente ao alternar o menu e a largura", () => {
  const classes = new Set();
  const events = {};
  const toggleAttributes = {};
  const sidebarAttributes = {};
  let doc;
  const media = { matches: true, addEventListener(type, callback) { assert.equal(type, "change"); this.changed = callback; } };
  const toggle = {
    addEventListener(type, callback) { events["toggle:" + type] = callback; },
    setAttribute(name, value) { toggleAttributes[name] = value; },
    focus() { doc.activeElement = toggle; }
  };
  const overlay = { addEventListener(type, callback) { events["overlay:" + type] = callback; } };
  const link = { addEventListener(type, callback) { events["link:" + type] = callback; } };
  const sidebar = {
    inert: false,
    contains(node) { return node === link; },
    setAttribute(name, value) { sidebarAttributes[name] = value; }
  };
  const mount = {
    innerHTML: "",
    querySelector(selector) {
      return ({
        "#teacherShellToggle": toggle,
        "#teacherShellOverlay": overlay,
        "#teacherShellSidebar": sidebar
      })[selector] ?? null;
    },
    querySelectorAll(selector) { return selector === ".teacher-shell-sidebar a" ? [link] : []; }
  };
  doc = {
    defaultView: { matchMedia(query) { assert.equal(query, "(max-width: 760px)"); return media; } },
    activeElement: null,
    body: {
      classList: {
        contains(value) { return classes.has(value); },
        remove(value) { classes.delete(value); },
        toggle(value) {
          if (classes.has(value)) { classes.delete(value); return false; }
          classes.add(value);
          return true;
        }
      }
    },
    querySelector(selector) { return selector === "[data-salta-admin-shell]" ? mount : null; },
    addEventListener(type, callback) { events["document:" + type] = callback; }
  };

  assert.equal(mountAdminShell(doc), true);
  assert.equal(sidebar.inert, true, "a navegação fechada não pode receber Tab no mobile");
  assert.equal(sidebarAttributes["aria-hidden"], "true");

  events["toggle:click"]();
  assert.equal(sidebar.inert, false);
  assert.equal(sidebarAttributes["aria-hidden"], "false");
  assert.equal(toggleAttributes["aria-expanded"], "true");

  doc.activeElement = link;
  events["document:keydown"]({ key: "Escape" });
  assert.equal(sidebar.inert, true);
  assert.equal(toggleAttributes["aria-expanded"], "false");
  assert.equal(doc.activeElement, toggle, "ao fechar, o foco retorna ao controle visível");

  events["toggle:click"]();
  events["overlay:click"]();
  assert.equal(sidebar.inert, true);
  assert.equal(doc.activeElement, toggle);

  media.matches = false;
  media.changed();
  assert.equal(sidebar.inert, false, "no desktop a navegação é acessível");

  media.matches = true;
  media.changed();
  assert.equal(sidebar.inert, true, "voltar ao mobile fecha a navegação");
});
