import type { SalesSignals } from "@raio-x-site/core";
import { describe, expect, it } from "vitest";

import { parseDocument } from "./parse-document.js";

const read = (html: string): SalesSignals => parseDocument(html, "https://example.com/").sales;
const link = (href: string, text = "x"): string => `<a href="${href}">${text}</a>`;

describe("ways to get in touch", () => {
  it.each([
    ["https://wa.me/5541999991234", ["5541999991234"]],
    ["//wa.me/5541999991234?text=Oi", ["5541999991234"]],
    ["https://api.whatsapp.com/send?phone=5541999991234&text=Oi", ["5541999991234"]],
    ["https://web.whatsapp.com/send?phone=%2B55%2041%2099999-1234", ["5541999991234"]],
    ["whatsapp://send?phone=5541999991234", ["5541999991234"]],
    ["https://wa.me/message/ABC123", []],
    ["https://wa.link/abc123", []],
  ])("reads the WhatsApp link %s", (href, phones) => {
    expect(read(link(href))).toMatchObject({ whatsapp: true, clickablePhones: phones });
  });

  it.each([
    "https://wa.me/?text=Veja%20este%20post",
    "https://api.whatsapp.com/send?text=Veja",
    "whatsapp://send?text=Veja",
    "https://www.whatsapp.com/",
    "https://wa.me.evil.test/5541999991234",
  ])("does not take a share link for a contact: %s", (href) => {
    expect(read(link(href)).whatsapp).toBe(false);
  });

  it("sees a WhatsApp button that is not a link", () => {
    expect(
      read(`<button onclick="window.open('https://wa.me/5541999991234')">Zap</button>`).whatsapp,
    ).toBe(true);
    expect(read('<div class="joinchat joinchat--right"></div>').whatsapp).toBe(true);
    expect(read("<script>open('https://wa.me/5541999991234')</script>").whatsapp).toBe(false);
  });

  it.each([
    [`<button onclick="window.open('https://wa.me/5541999991234?text=Oi')">x</button>`, true],
    [`<div data-href="//web.whatsapp.com/send?phone=5541999991234">x</div>`, true],
    [`<button onclick="location='whatsapp://send?phone=5541999991234'">x</button>`, true],
    [`<button onclick="window.open('https://api.whatsapp.com/send?text=Veja')">x</button>`, false],
    [`<button data-url="https://wa.me/?text=Veja">x</button>`, false],
    [`<button data-url="whatsapp://send?text=Veja">x</button>`, false],
    [`<button data-url="https://falsowa.me/5541999991234">x</button>`, false],
  ])("follows the same rule outside links: %s", (html, contact) => {
    expect(read(html)).toMatchObject({
      whatsapp: contact,
      clickablePhones: contact ? ["5541999991234"] : [],
    });
  });

  it("reads tel: and mailto: links", () => {
    expect(read(link("tel:+55 (41) 3333-4444") + link("mailto:oi@example.com"))).toMatchObject({
      phoneLink: true,
      clickablePhones: ["554133334444"],
      emailLink: true,
    });
    expect(read(link("mailto:?subject=Veja")).emailLink).toBe(false);
  });

  it.each([
    "(41) 3333-4444",
    "(41) 99999-1234",
    "(041) 3333 4444",
    "41 99999-1234",
    "41 3333-4444",
    "0800 123 4567",
  ])("finds the phone %s in the text", (phone) => {
    expect(read(`<p>Ligue: <b>${phone}</b>.</p>`).writtenPhones).toEqual([phone]);
  });

  it.each([
    "12.345.678/0001-90",
    "123.456.789-09",
    "80420-090",
    "2019-2024",
    "R$ 1.234,56",
    "Pedido 12345678901234",
    "7891234567895",
  ])("does not take %s for a phone", (text) => {
    expect(read(`<p>${text}</p>`).writtenPhones).toEqual([]);
  });

  it("does not read phones from scripts, styles or the page title", () => {
    const html =
      "<title>(41) 3333-4444</title><style>/* (41) 3333-4444 */</style><script>'(41) 3333-4444'</script>";
    expect(read(html).writtenPhones).toEqual([]);
  });

  it.each([
    ["<form><input name=nome><input type=email></form>", true],
    ["<form><input type=email><textarea></textarea></form>", true],
    ["<form><input type=email></form>", false],
    ["<form><input type=search name=q></form>", false],
    ['<form role="search"><input name=a><input name=b></form>', false],
    ["<form><input type=email><input type=password><input name=code></form>", false],
    ["<form><input type=hidden name=a><input type=hidden name=b></form>", false],
    ["<input name=a><input name=b><textarea></textarea>", false],
  ])("tells a contact form from the others: %s", (html, expected) => {
    expect(read(html).contactForm).toBe(expected);
  });
});

describe("what makes someone trust and act", () => {
  it.each([
    link("/p", "Peça pelo WhatsApp"),
    link("/p", " Solicite um <b>orçamento</b>"),
    "<button>Agende sua visita</button>",
    '<input type="submit" value="Comprar agora">',
    link("/p", "Fale conosco"),
  ])("recognizes a call to action: %s", (html) => {
    expect(read(html).callToAction).not.toBeNull();
  });

  it.each([
    link("/p", "Contato"),
    link("/p", "Sobre a compra da empresa"),
    link("/p", "Agenda"),
    link("/p", "Falhas conhecidas"),
    "<button>Faça login</button>",
    "<button>Menu</button>",
  ])("does not take every link for one: %s", (html) => {
    expect(read(html).callToAction).toBeNull();
  });

  it.each([
    "Rua das Flores, 123",
    "Av. Sete de Setembro, nº 4500",
    "Curitiba, 80420-090",
    '<script type="application/ld+json">{"@graph":[{"@type":"Bakery","address":{"streetAddress":"Rua A"}}]}</script>',
  ])("finds the address in: %s", (html) => {
    expect(read(`<p>${html}</p>`).address).toBe(true);
  });

  it.each([
    ['<iframe src="https://www.google.com/maps/embed?pb=1"></iframe>', true],
    [link("https://maps.app.goo.gl/abc"), true],
    [link("https://waze.com/ul?ll=1,2"), true],
    [link("https://www.google.com/search?q=mapa"), false],
    [link("https://google.com.evil.test/maps"), false],
  ])("finds the map in: %s", (html, expected) => {
    expect(read(html).map).toBe(expected);
  });

  it.each([
    "Seg a sex, das 8h às 18h",
    "08:00 - 18:30",
    "Horário de atendimento: consulte",
    '<script type="application/ld+json">{"@type":"Store","openingHours":"Mo-Fr 08:00-18:00"}</script>',
  ])("finds the opening hours in: %s", (html) => {
    expect(read(`<p>${html}</p>`).openingHours).toBe(true);
  });

  it.each([
    "<h2>Depoimentos</h2>",
    "<h2>O que dizem nossos clientes</h2>",
    '<div class="testimonial-card">Ótimo!</div>',
    '<script type="application/ld+json">[{"@type":"Product","aggregateRating":{"ratingValue":5}}]</script>',
  ])("finds the testimonials in: %s", (html) => {
    expect(read(html).testimonials).toBe(true);
  });

  it("collects the words of a business, each once", () => {
    const signals = read(
      `<title>Loja de tintas</title><h1>Orçamento na hora</h1><a href="/o">Orçamento</a><p>R$ 10</p>`,
    );
    expect(signals.businessWords).toEqual(["orçamento", "loja", "preço"]);
    expect(read("<title>Notas de um lojista</title>").businessWords).toEqual([]);
  });
});

describe("hostile pages", () => {
  it("skips a broken JSON-LD block and stops at a limit of nodes", () => {
    const nested = `${'{"a":'.repeat(3000)}{"openingHours":"x"}${"}".repeat(3000)}`;
    const html = `<script type="application/ld+json">{oops</script><script type="application/ld+json">${nested}</script>`;
    expect(read(html)).toMatchObject({ businessData: false, openingHours: false });
  });

  it("answers in time to text made to slow the patterns down", () => {
    const bait = [
      "rua a".repeat(40_000),
      "(41) 9".repeat(33_000),
      "8h ".repeat(60_000),
      "avenida ".repeat(25_000),
      " ".repeat(200_000),
    ];
    const start = performance.now();
    for (const text of bait) read(`<p>${text}</p>`);
    expect(performance.now() - start).toBeLessThan(3000);
  });
});
