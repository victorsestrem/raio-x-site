import { describe, expect, it } from "vitest";

import { parseDocument } from "./parse-document.js";

const PAGE = `<!DOCTYPE html>
<HTML LANG="pt-BR">
<head>
  <title>  Padaria   do João &amp; Filhos </title>
  <meta name="Description" content="  Pães  artesanais em Curitiba. ">
  <meta name="robots" content="NOINDEX, follow">
  <meta property="og:title" content="Padaria">
  <meta property="og:title" content="ignored second value">
  <meta property="og:image" content="https://cdn.example.com/og.jpg">
  <meta name="twitter:card" content="summary_large_image">
  <meta name="viewport">
  <link rel="canonical" href=" https://example.com/ ">
  <link rel="icon" href="/favicon.ico">
  <link rel="apple-touch-icon" href="/apple.png">
  <link rel="stylesheet" href="/s.css">
  <link rel="icon">
  <script type="application/ld+json">{"@type":"Bakery","name":"Padaria"}</script>
  <script>var notJsonLd = 1;</script>
</head>
<body>
  <svg><title>Ícone</title><text>h1</text></svg>
  <h1>Pães <em>frescos</em></h1>
  <h3>Pulei o h2</h3>
  <h2>
    Contato
  </h2>
  <a href="/sobre">Sobre</a>
  <a href="contato#form">Contato</a>
  <a href="https://other.com/x">Fora</a>
  <a href="mailto:a@b.com">Mail</a>
  <a href="javascript:void(0)">JS</a>
  <a href="/sobre">Sobre de novo</a>
  <a href="http://[bad">Ruim</a>
  <a>Sem href</a>
</body>
</HTML>`;

describe("parseDocument", () => {
  const doc = parseDocument(PAGE, "https://example.com/inicio/");

  it("reads lang, title (entities decoded, whitespace collapsed) and title count", () => {
    expect(doc.lang).toBe("pt-BR");
    expect(doc.title).toBe("Padaria do João & Filhos");
    expect(doc.titleCount).toBe(1);
  });

  it("reads meta description and robots", () => {
    expect(doc.metaDescription).toBe("Pães artesanais em Curitiba.");
    expect(doc.metaRobots).toBe("noindex, follow");
  });

  it("reads canonical and icons as written", () => {
    expect(doc.canonical).toBe("https://example.com/");
    expect(doc.icons).toEqual(["/favicon.ico", "/apple.png"]);
  });

  it("keeps the first Open Graph and Twitter values", () => {
    expect(doc.openGraph).toEqual({
      "og:title": "Padaria",
      "og:image": "https://cdn.example.com/og.jpg",
    });
    expect(doc.twitter).toEqual({ "twitter:card": "summary_large_image" });
  });

  it("reads JSON-LD blocks only", () => {
    expect(doc.jsonLd).toEqual(['{"@type":"Bakery","name":"Padaria"}']);
  });

  it("reads headings in order with nested text, ignoring SVG", () => {
    expect(doc.headings).toEqual([
      { level: 1, text: "Pães frescos" },
      { level: 3, text: "Pulei o h2" },
      { level: 2, text: "Contato" },
    ]);
  });

  it("resolves links against the page URL, http(s) only, without fragments, deduplicated", () => {
    expect(doc.links).toEqual([
      "https://example.com/sobre",
      "https://example.com/inicio/contato",
      "https://other.com/x",
    ]);
  });

  it("honours <base href> and ignores an invalid one", () => {
    const withBase = parseDocument(
      '<base href="https://cdn.example.com/a/"><a href="b">x</a>',
      "https://example.com/",
    );
    expect(withBase.links).toEqual(["https://cdn.example.com/a/b"]);
    const badBase = parseDocument(
      '<base href="http://[bad"><a href="b">x</a>',
      "https://example.com/",
    );
    expect(badBase.links).toEqual(["https://example.com/b"]);
  });

  it("returns nulls and empty lists for an empty page", () => {
    expect(parseDocument("", "https://example.com/")).toEqual({
      lang: null,
      title: null,
      titleCount: 0,
      metaDescription: null,
      metaRobots: null,
      canonical: null,
      headings: [],
      links: [],
      icons: [],
      openGraph: {},
      twitter: {},
      jsonLd: [],
      generator: null,
      forms: [],
      resources: [],
      duplicateIds: [],
      commentCount: 0,
      privacyLinks: [],
      sales: {
        whatsapp: false,
        clickablePhones: [],
        phoneLink: false,
        writtenPhones: [],
        emailLink: false,
        contactForm: false,
        callToAction: null,
        address: false,
        map: false,
        openingHours: false,
        testimonials: false,
        businessData: false,
        businessWords: [],
      },
    });
  });

  it("lists repeated ids (SVG included) and counts comments without keeping their text", () => {
    const doc = parseDocument(
      `<div id="menu"></div><nav id="menu"></nav><svg><g id="icon"></g><g id="icon"></g></svg>
       <p id="unique"></p><!-- TODO: senha do admin é 1234 --><!-- --><!--[if IE]><p>old</p><![endif]-->
       <!-- wp:paragraph -->`,
      "https://example.com/",
    );
    expect(doc.duplicateIds).toEqual(["menu", "icon"]);
    expect(doc.commentCount).toBe(2);
    expect(JSON.stringify(doc)).not.toContain("1234");
  });

  it("counts several titles and keeps the first; treats an empty lang as missing", () => {
    const doc2 = parseDocument(
      '<html lang=" "><title>A</title><title>B</title>',
      "https://example.com/",
    );
    expect(doc2.title).toBe("A");
    expect(doc2.titleCount).toBe(2);
    expect(doc2.lang).toBeNull();
  });

  it("caps the number of links", () => {
    const many = Array.from({ length: 1200 }, (_, i) => `<a href="/p${String(i)}">x</a>`).join("");
    expect(parseDocument(many, "https://example.com/").links).toHaveLength(1000);
  });

  it("reads the generator, the forms and what the page loads", () => {
    const html = `<head>
      <meta name="generator" content="  WordPress   6.4.2 ">
      <meta name="generator" content="ignored">
      <link rel="stylesheet" href="/style.css?ver=1">
      <link rel="preload" href="/font.woff2">
      <script src="https://cdn.example.net/jquery-3.6.0.min.js"></script>
      <script>inline()</script>
    </head><body>
      <img src="/a.png#x"><img src="/a.png"><img src="data:image/png;base64,AAA"><img>
      <iframe src="//www.youtube.com/embed/x"></iframe>
      <form action="http://example.com/send" method="POST"></form>
      <form></form>
      <form action="javascript:void(0)" method=""></form>
    </body>`;
    const parsed = parseDocument(html, "https://example.com/contato");
    expect(parsed.generator).toBe("WordPress 6.4.2");
    expect(parsed.resources).toEqual([
      { kind: "stylesheet", url: "https://example.com/style.css?ver=1" },
      { kind: "script", url: "https://cdn.example.net/jquery-3.6.0.min.js" },
      { kind: "image", url: "https://example.com/a.png" },
      { kind: "iframe", url: "https://www.youtube.com/embed/x" },
    ]);
    expect(parsed.forms).toEqual([
      { action: "http://example.com/send", method: "post" },
      { action: "https://example.com/contato", method: "get" },
      { action: "javascript:void(0)", method: "get" },
    ]);
  });

  it("keeps the links about privacy, by text or by address, with what they say", () => {
    const parsed = parseDocument(
      `<a href="/politica"> Política de <b>Privacidade</b> </a>
       <a href="/privacy#top"><img src="/x.png"></a>
       <a href="/lgpd" aria-label="Seus dados"><svg><path/></svg></a>
       <a href="/sobre">Sobre</a><a href="javascript:void(0)">Preferências de cookies</a>
       ${"<a href='/cookies'>Cookies</a>".repeat(20)}`,
      "https://example.com/",
    );
    expect(parsed.privacyLinks.slice(0, 4)).toEqual([
      { url: "https://example.com/politica", text: "Política de Privacidade" },
      { url: "https://example.com/privacy", text: "" },
      { url: "https://example.com/lgpd", text: "Seus dados" },
      { url: "https://example.com/cookies", text: "Cookies" },
    ]);
    expect(parsed.privacyLinks).toHaveLength(10);
  });

  it("caps resources and forms", () => {
    const imgs = Array.from({ length: 600 }, (_, i) => `<img src="/i${String(i)}.png">`).join("");
    const forms = "<form></form>".repeat(60);
    const parsed = parseDocument(imgs + forms, "https://example.com/");
    expect(parsed.resources).toHaveLength(500);
    expect(parsed.forms).toHaveLength(50);
  });
});
