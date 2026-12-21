import { scoreArea, severityRank, type Finding } from "@raio-x-site/core";
import { describe, expect, it } from "vitest";

import { page, site } from "../test-helpers.js";
import { salesCheck } from "./index.js";

const run = async (...html: string[]): Promise<readonly Finding[]> => {
  const result = await salesCheck.run(
    site({ pages: html.map((body) => page({ html: body })) }),
    undefined as never,
  );
  if (!result.ok) throw new Error("checks never return an error");
  return result.value;
};

const statusOf = (findings: readonly Finding[]): Record<string, string> =>
  Object.fromEntries(findings.map(({ id, status }) => [id.replace("sales/", ""), status]));

const BAKERY = `<title>Padaria Pão Quente — encomendas em Curitiba</title>
  <h1>Pães artesanais</h1>
  <a href="https://wa.me/5541999991234">Peça pelo WhatsApp</a>
  <a href="tel:+554133334444">(41) 3333-4444</a>
  <form action="/enviar"><input name="nome"><input type="email"><textarea></textarea></form>
  <h2>Depoimentos</h2>
  <p>Rua das Flores, 123 — seg a sáb, das 7h às 19h — WhatsApp (41) 99999-1234</p>`;

const NEGLECTED = `<title>Oficina do Zé — consertos</title><h1>Orçamento na hora</h1>
  <a href="/contato">Contato</a>`;

const PERSONAL = `<title>Notas do João</title><h1>O que ando lendo</h1>
  <p>Escrevo sobre livros e viagens.</p><a href="/sobre">Sobre mim</a>
  <a href="https://wa.me/?text=Veja">Compartilhar</a>`;

describe("sales", () => {
  it("gives a complete bakery 100", async () => {
    const findings = await run(BAKERY);
    expect(findings.every(({ status }) => status === "passed")).toBe(true);
    expect(findings).toHaveLength(8);
    expect(scoreArea("sales", findings).score).toBe(100);
  });

  it("charges a business without contact once for it, and never above medium", async () => {
    const findings = await run(NEGLECTED);
    expect(statusOf(findings)).toEqual({
      "contact-channel": "failed",
      "call-to-action": "failed",
      address: "failed",
      testimonials: "failed",
    });
    expect(scoreArea("sales", findings).score).toBe(72);
    for (const { severity } of findings)
      expect(severityRank(severity)).toBeGreaterThanOrEqual(severityRank("medium"));
  });

  it("does not grade a site that sells nothing", async () => {
    const findings = await run(PERSONAL);
    expect(findings).toHaveLength(1);
    expect(findings[0]).toMatchObject({ id: "sales/not-a-business", severity: "info" });
    expect(scoreArea("sales", findings).score).toBeNull();
  });

  it("needs more than one weak sign to call a site a business", async () => {
    expect(statusOf(await run("<h1>Clientes que marcaram minha carreira</h1>"))).toEqual({
      "not-a-business": "passed",
    });
    expect(statusOf(await run("<h1>Clientes e serviços</h1>"))).not.toHaveProperty(
      "not-a-business",
    );
  });

  it("lists only the phones that no link dials, across pages", async () => {
    const findings = await run(
      `<h1>Loja</h1><p>(41) 3333-4444 ou (41) 98888-7777</p>`,
      `<a href="https://wa.me/5541988887777">Fale com a gente</a>`,
    );
    const finding = findings.find(({ id }) => id === "sales/phone-not-clickable");
    expect(finding).toMatchObject({ status: "failed", severity: "medium" });
    expect(finding?.evidence).toBe("Sem link: (41) 3333-4444.");
  });

  it("says nothing about phones when there are none, nor about hours without a place", async () => {
    const statuses = statusOf(
      await run(`<h1>Loja de cursos</h1><p>R$ 50</p><a href="mailto:a@example.com">E-mail</a>`),
    );
    expect(statuses).not.toHaveProperty("phone-not-clickable");
    expect(statuses).not.toHaveProperty("opening-hours");
    expect(statuses).toMatchObject({ "contact-channel": "passed", "whatsapp-link": "failed" });
  });

  it("asks for opening hours when there is a place to go", async () => {
    const statuses = statusOf(await run(`<h1>Loja</h1><p>(41) 3333-4444, Rua das Flores, 12</p>`));
    expect(statuses).toMatchObject({ address: "passed", "opening-hours": "failed" });
  });

  it("counts a form of another service inside an iframe", async () => {
    const statuses = statusOf(
      await run(
        `${NEGLECTED}<iframe src="https://docs.google.com/forms/d/e/1/viewform"></iframe>
         <iframe src="https://form.typeform.com/to/x"></iframe>`,
      ),
    );
    expect(statuses["contact-form"]).toBe("passed");
  });

  it("does not judge what it could not read", async () => {
    expect(statusOf(await run('<div id="root"></div><script src="/app.js"></script>'))).toEqual({
      "contact-channel": "not-checked",
    });
    const result = await salesCheck.run(
      site({ pages: [page({ notHtml: true })] }),
      undefined as never,
    );
    expect(result.ok && result.value[0]?.status).toBe("not-checked");
  });
});
