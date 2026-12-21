import type { BrowserPage, CookieNotice } from "@raio-x-site/core";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

import { parseCookieNotice } from "./cookie-notice.js";
import { MAX_COOKIES } from "./playwright-browser.js";
import { browserOn, installedEngines, openOn } from "./test-helpers.js";

const FIXED = "position:fixed;bottom:0;left:0;right:0;background:#fff;padding:16px";
const TEXT = "<p>Usamos cookies para melhorar a sua experiência.</p>";
const PAINTED = "background:#060;color:#fff;border:0;width:140px;height:44px;font-size:16px";
const OUTLINED =
  "background:#fff;color:#060;border:2px solid #060;width:140px;height:44px;font-size:16px";
const PLAIN = "background:none;border:0;height:20px;font-size:12px;color:#777";

const button = (label: string, style: string) => `<button style="${style}">${label}</button>`;
const shadow = (mode: "open" | "closed") => `<aviso-cookies></aviso-cookies><script>
  document.querySelector("aviso-cookies").attachShadow({ mode: "${mode}" }).innerHTML =
    '<div style="${FIXED}">${TEXT}${button("Aceitar", PAINTED)}${button("Rejeitar", PAINTED)}</div>';
</script>`;

const PAGES = {
  sem: `<h1>Padaria</h1><footer><a href="/cookies">Política de cookies</a></footer>`,
  igual: `<div style="${FIXED}">${TEXT}${button("Aceitar todos", PAINTED)}${button("Rejeitar todos", OUTLINED)}</div>`,
  desigual: `<div style="${FIXED}">${TEXT}${button("Aceitar", PAINTED)}<a href="#" style="${PLAIN}">Continuar sem aceitar</a></div>`,
  "so-aceitar": `<div class="barra-cookies"><div>${TEXT}</div><div>${button("Entendi", PAINTED)}</div></div>`,
  ferramenta: `<div id="onetrust-banner-sdk" style="${FIXED}">${TEXT}${button("Aceitar todos os cookies", PAINTED)}</div>`,
  desconhecidos: `<div id="onetrust-banner-sdk" style="${FIXED}">${TEXT}${button("Fechar", PAINTED)}
    <button style="${PAINTED}"><svg></svg></button><a href="/p">Política de cookies</a>
    <a href="#">Continuar a navegação apenas com os cookies que são estritamente necessários ao site</a>
    <button style="display:none">Escondido</button></div>`,
  dispensar: `<div style="${FIXED}">${TEXT}${button("Aceitar", PAINTED)}${button("Dispensar", PAINTED)}</div>`,
  preferencias: `<div style="${FIXED}">${TEXT}${button("Aceitar", PAINTED)}${button("Configurar cookies", PAINTED)}
    <a href="#">Preferências</a><a href="/p">Saiba mais</a></div>`,
  hostil: `<h1>Página</h1><div style="${FIXED}">${TEXT}${button("Aceitar", PAINTED)}</div>
    <script>Element.prototype.matches = () => { throw new Error("quebrado de propósito"); };</script>`,
  "muitos-spans": `<div style="${FIXED}">${TEXT}${button("Aceitar", PAINTED)}${"<div><span onclick='void 0'>Dispensar</span></div>".repeat(60)}</div>`,
  muitos: "<div>cookies <button>Aceitar</button>".repeat(300),
  ...Object.fromEntries(
    Object.entries({
      onclick: `<span onclick="void 0">Rejeitar</span>`,
      tabindex: `<div tabindex="0">Rejeitar</div>`,
      cursor: `<span style="cursor:pointer">Rejeitar <b>todos</b></span>`,
      moldura: `<div style="cursor:pointer"><svg width="9" height="9"></svg><span>Rejeitar</span><span>Depois</span></div>`,
      desconhecido: `<div tabindex="0">Texto <span style="cursor:pointer">Dispensar</span></div>
        <span style="cursor:pointer"><i style="display:inline-block;width:9px;height:9px"></i></span>`,
      script: `<span id="r">Rejeitar</span><script>r.addEventListener("click", () => undefined)</script>`,
      nada: `<span>Rejeitar</span><p tabindex="-1">Texto</p><button><span>Aceitar</span></button>
        <label style="cursor:pointer"><input type="checkbox"> Publicidade</label>`,
    }).map(([name, extra]) => [
      `span-${name}`,
      `<div style="${FIXED}" tabindex="0">${TEXT}${button("Aceitar", PAINTED)}${extra}</div>`,
    ]),
  ),
  ...Object.fromEntries(
    Object.entries({
      fechar: button("Fechar", PAINTED),
      x: `<span style="cursor:pointer">×</span>`,
      "aria-label": `<button aria-label="Close"><svg></svg></button>`,
      title: `<button title="Fechar"><svg></svg></button>`,
      "e-aceitar": button("Fechar e continuar", PAINTED),
    }).map(([name, extra]) => [
      `fechar-${name}`,
      `<div style="${FIXED}">${TEXT}${button("Aceitar", PAINTED)}${button("Preferências", PAINTED)}${extra}</div>`,
    ]),
  ),
  acordo: `<div style="${FIXED}">${TEXT}${button("Estou de acordo", PAINTED)}${button("Não, obrigado", PAINTED)}</div>`,
  marcada: `<div role="dialog">${TEXT}
    <label><input type="checkbox" checked disabled> Necessários</label>
    <label><input type="checkbox" checked> Essenciais do site</label>
    <label><input type="checkbox" checked> Publicidade</label>
    <label><input type="checkbox"> Estatística</label>
    <div style="display:none"><label><input type="checkbox" checked> Escondida</label></div>
    ${button("Aceitar", PAINTED)}${button("Recusar", PAINTED)}</div>`,
  "sem-botao": `<div style="${FIXED}">${TEXT}<div><span>Aceitar</span> <span>Recusar</span></div></div>`,
  "dialogo-sem-botao": `<div role="dialog">${TEXT}<div class="sim">Ok</div></div>`,
  "fixo-sem-cookie": `<header style="position:sticky;top:0">Padaria · <span>Menu</span></header><p>Usamos farinha orgânica.</p>`,
  necessarios: `<div style="${FIXED}"><p>Este site usa apenas cookies necessários.</p>${button("OK", PAINTED)}</div>`,
  iframe: `<iframe title="Aviso de cookies" src="https://avisos.test/" style="${FIXED};height:200px"></iframe>`,
  aberto: shadow("open"),
  fechado: shadow("closed"),
  // Text about privacy next to a button that has nothing to do with cookies.
  formulario: `<form><p>Leia a política de privacidade.</p><button>Continuar</button></form>`,
};

const routes = Object.fromEntries(
  Object.entries(PAGES).map(([name, body]) => [
    `https://${name}.test/`,
    {
      body: `<!doctype html><html lang="pt-BR"><head><meta charset="utf-8"><title>x</title></head><body>${body}</body></html>`,
    },
  ]),
);

const engines = await installedEngines();

describe.each(engines)("the cookie notice in a real browser — %s", (engine) => {
  let browser: BrowserPage;

  beforeAll(async () => {
    browser = await browserOn({ ...routes, "https://avisos.test/": { body: "<p>Cookies</p>" } });
  }, 60_000);

  afterAll(async () => {
    await browser.close();
  });

  const notice = async (name: string): Promise<CookieNotice | null> =>
    (await openOn(browser, engine, `https://${name}.test/`)).cookieNotice;

  it.each([
    ["sem", { kind: "none" }],
    ["formulario", { kind: "none" }],
    ["fixo-sem-cookie", { kind: "none" }],
    ["sem-botao", { kind: "unreadable", where: "no-buttons" }],
    ["dialogo-sem-botao", { kind: "unreadable", where: "no-buttons" }],
    ["iframe", { kind: "unreadable", where: "iframe" }],
    ["fechado", { kind: "unreadable", where: "closed-shadow-root" }],
  ] as const)("%s", async (name, expected) => {
    expect(await notice(name)).toEqual(expected);
  });

  it("measures two buttons that stand out alike", async () => {
    expect(await notice("igual")).toEqual({
      kind: "seen",
      tool: null,
      accept: {
        label: "Aceitar todos",
        width: 140,
        height: 44,
        fontSizePx: 16,
        looksLikeButton: true,
      },
      reject: expect.objectContaining({
        label: "Rejeitar todos",
        height: 44,
        looksLikeButton: true,
      }) as unknown,
      close: false,
      others: [],
      preTicked: [],
      necessaryOnly: false,
      unmarkedReject: null,
    });
  });

  it("sees that the refusal is plain text next to a painted button", async () => {
    expect(await notice("desigual")).toMatchObject({
      accept: { label: "Aceitar", looksLikeButton: true },
      reject: { label: "Continuar sem aceitar", fontSizePx: 12, looksLikeButton: false },
    });
  });

  it("finds a notice named after cookies, without a refusal", async () => {
    expect(await notice("so-aceitar")).toMatchObject({
      tool: null,
      accept: { label: "Entendi" },
      reject: null,
    });
  });

  it("names the tool of a known notice", async () => {
    expect(await notice("ferramenta")).toMatchObject({ tool: "OneTrust", reject: null });
  });

  it("lists the buttons it cannot tell what they do, and leaves out links that explain", async () => {
    expect(await notice("desconhecidos")).toMatchObject({
      tool: "OneTrust",
      accept: null,
      reject: null,
      close: true,
      others: ["botão sem texto", "Continuar a navegação apenas com os cookies que são estritam"],
    });
  });

  it("tells a button that may refuse from one that only opens the preferences", async () => {
    expect(await notice("dispensar")).toMatchObject({ reject: null, others: ["Dispensar"] });
    expect(await notice("preferencias")).toMatchObject({ reject: null, others: [] });
  });

  it.each([
    ["onclick", "Rejeitar", []],
    ["tabindex", "Rejeitar", []],
    ["cursor", "Rejeitar todos", []],
    ["moldura", "Rejeitar", ["Depois"]],
    ["desconhecido", null, ["Dispensar", "botão sem texto"]],
    ["script", null, []],
    ["nada", null, []],
  ])("reads what works like a button without being one: %s", async (name, reject, others) => {
    const seen = await notice(`span-${name}`);
    if (seen?.kind !== "seen") throw new Error("the notice was not seen");
    expect(seen.accept?.label).toBe("Aceitar");
    expect(seen.reject?.label ?? null).toBe(reject);
    expect(seen.others).toEqual(others);
    expect(seen.unmarkedReject).toBe(["script", "nada"].includes(name) ? "Rejeitar" : null);
  });

  it.each([
    ["fechar", true, []],
    ["x", true, []],
    ["aria-label", true, []],
    ["title", true, []],
    ["e-aceitar", false, ["Fechar e continuar"]],
  ])("tells a button that only closes the notice: %s", async (name, close, others) => {
    expect(await notice(`fechar-${name}`)).toMatchObject({ reject: null, close, others });
  });

  it("understands other clear ways to agree and to refuse", async () => {
    expect(await notice("acordo")).toMatchObject({
      accept: { label: "Estou de acordo" },
      reject: { label: "Não, obrigado" },
      others: [],
    });
  });

  it("lists only optional choices that are ticked, enabled and on the screen", async () => {
    expect(await notice("marcada")).toMatchObject({ preTicked: ["Publicidade"] });
  });

  it("reads a notice that says only necessary cookies are used", async () => {
    expect(await notice("necessarios")).toMatchObject({ kind: "seen", necessaryOnly: true });
  });

  it("loses only this answer, not the visit, on a page that breaks what the script calls", async () => {
    const visit = await openOn(browser, engine, "https://hostil.test/");
    expect(visit.cookieNotice).toBeNull();
    expect(visit.screenshot.byteLength).toBeGreaterThan(0);
    expect(visit.layout.viewportWidth).toBe(390);
  });

  it("gives up, without saying there is none, on a page with too many candidates", async () => {
    expect(await notice("muitos")).toBeNull();
    expect(await notice("muitos-spans")).toBeNull();
  });

  it("looks into an open shadow root", async () => {
    expect(await notice("aberto")).toMatchObject({
      accept: { label: "Aceitar" },
      reject: { label: "Rejeitar" },
    });
  });
});

describe.each(engines)("what a page stores before anything is accepted — %s", (engine) => {
  it("keeps the name and the domain of each cookie, never the value, and counts beacons", async () => {
    const browser = await browserOn({
      "https://loja.test/": {
        headers: { "set-cookie": "sessao=valor-secreto-1; path=/; secure" },
        body: `<!doctype html><title>x</title><script>
          document.cookie = "_fbp=valor-secreto-2; path=/";
          navigator.sendBeacon("https://www.facebook.com/tr/?id=1", "x");
        </script>`,
      },
      "https://www.facebook.com/tr/?id=1": { body: "" },
    });
    try {
      const visit = await openOn(browser, engine, "https://loja.test/");
      expect([...visit.cookies].sort((a, b) => a.name.localeCompare(b.name))).toEqual([
        { name: "_fbp", domain: "loja.test" },
        { name: "sessao", domain: "loja.test" },
      ]);
      expect(JSON.stringify(visit)).not.toContain("valor-secreto");
      expect(visit.requestsTruncated).toBe(false);
      expect(visit.cookiesTruncated).toBe(false);
      expect(visit.requests).toContainEqual(
        expect.objectContaining({ url: "https://www.facebook.com/tr/?id=1", outcome: "allowed" }),
      );
    } finally {
      await browser.close();
    }
  }, 60_000);
});

describe.each(engines)("a page that stores too many cookies — %s", (engine) => {
  it("lists the first ones and says the list was cut", async () => {
    const browser = await browserOn({
      "https://muitos.test/": {
        body: `<!doctype html><title>x</title><script>
          for (let i = 0; i <= ${String(MAX_COOKIES)}; i++) document.cookie = "c" + i + "=1; path=/";
        </script>`,
      },
    });
    try {
      const visit = await openOn(browser, engine, "https://muitos.test/");
      expect(visit.cookies).toHaveLength(MAX_COOKIES);
      expect(visit.cookiesTruncated).toBe(true);
    } finally {
      await browser.close();
    }
  }, 60_000);
});

describe("parseCookieNotice", () => {
  it.each([
    undefined,
    { kind: "outro" },
    { kind: "unreadable", where: "<b>" },
    {
      kind: "seen",
      tool: "Ferramenta inventada",
      accept: null,
      reject: null,
      close: false,
      others: [],
      preTicked: [],
      necessaryOnly: false,
      unmarkedReject: null,
    },
    {
      kind: "seen",
      tool: null,
      accept: null,
      reject: null,
      close: false,
      others: ["x".repeat(61)],
      preTicked: [],
      necessaryOnly: false,
      unmarkedReject: null,
    },
    {
      kind: "seen",
      tool: null,
      accept: null,
      reject: null,
      close: false,
      others: [],
      preTicked: [],
      necessaryOnly: false,
      unmarkedReject: "x".repeat(61),
    },
  ])("refuses an answer the script does not give: %j", (raw) => {
    expect(parseCookieNotice(raw)).toBeNull();
  });
});
