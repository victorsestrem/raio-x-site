import type { Rule } from "../define.js";

/** A missing sales item is an opportunity, not a defect: nothing here goes above medium. */
const sales = (rule: Omit<Rule, "area" | "id"> & { readonly slug: string }): Rule => {
  const { slug, ...texts } = rule;
  return { ...texts, id: `sales/${slug}`, area: "sales" };
};

export const notABusiness = sales({
  slug: "not-a-business",
  severity: "info",
  title: "Não parece um site que vende algo",
  passedTitle: "Não parece um site que vende algo",
  whyItMatters:
    "As conferências desta parte são para quem vende ou atende pelo site. Num blog pessoal ou numa página de projeto, a falta de telefone ou de endereço não é um problema.",
  howToFix:
    "Se o site é de um negócio, diga isso no título e na descrição: o que faz, para quem e em que cidade.",
});

export const contactChannel = sales({
  slug: "contact-channel",
  severity: "medium",
  title: "Nenhuma forma de contato à vista",
  passedTitle: "Tem como entrar em contato",
  whyItMatters:
    "Quem se interessou precisa achar em segundos como falar com você. Sem um caminho claro, a pessoa procura outro.",
  howToFix:
    "Ponha no topo e no rodapé de todas as páginas pelo menos um contato que funcione com um toque: WhatsApp, telefone ou e-mail.",
});

export const phoneNotClickable = sales({
  slug: "phone-not-clickable",
  severity: "medium",
  title: "Telefone escrito, mas sem link para tocar e ligar",
  passedTitle: "Telefones clicáveis",
  whyItMatters:
    "No celular, a pessoa espera tocar no número e ligar. Se precisar decorar ou copiar, parte delas desiste.",
  howToFix: 'Transforme o número em link: <a href="tel:+5541999999999">(41) 99999-9999</a>.',
});

export const callToAction = sales({
  slug: "call-to-action",
  severity: "medium",
  title: "Nenhum botão que chame para uma ação",
  passedTitle: "Tem botão que chama para uma ação",
  whyItMatters:
    "Um botão com um verbo claro (“Peça um orçamento”, “Agende uma visita”) diz à pessoa qual é o próximo passo. Sem ele, ela lê e vai embora.",
  howToFix:
    "Escolha a ação mais importante do site e faça dela um botão em destaque no começo da página, com um verbo no texto.",
});

export const whatsappLink = sales({
  slug: "whatsapp-link",
  severity: "low",
  title: "Sem link direto para o WhatsApp",
  passedTitle: "Tem link direto para o WhatsApp",
  whyItMatters:
    "No Brasil, muita gente prefere escrever a ligar. Um link abre a conversa já com o número certo.",
  howToFix:
    "Crie um link https://wa.me/55 seguido do DDD e do número, só com dígitos. Se o negócio não atende pelo WhatsApp, ignore este item.",
});

export const contactForm = sales({
  slug: "contact-form",
  severity: "low",
  title: "Sem formulário de contato",
  passedTitle: "Tem formulário de contato",
  whyItMatters:
    "O formulário recebe o pedido de quem chega fora do horário ou não quer conversar na hora.",
  howToFix:
    "Ofereça um formulário curto (nome, contato e mensagem) e diga em quanto tempo responde.",
});

export const address = sales({
  slug: "address",
  severity: "low",
  title: "Sem endereço nem mapa",
  passedTitle: "Tem endereço ou mapa",
  whyItMatters:
    "O endereço mostra que o negócio existe de verdade e ajuda quem procura algo perto. Quem atende só pela internet pode dizer isso.",
  howToFix:
    "Escreva o endereço completo no rodapé, com link para o mapa. Se não atende no local, diga a região atendida.",
});

export const openingHours = sales({
  slug: "opening-hours",
  severity: "low",
  title: "Sem horário de funcionamento",
  passedTitle: "Tem horário de funcionamento",
  whyItMatters: "Quem pensa em ir até lá quer saber se está aberto antes de sair de casa.",
  howToFix: "Escreva os dias e os horários perto do endereço e mantenha-os em dia nos feriados.",
});

export const testimonials = sales({
  slug: "testimonials",
  severity: "low",
  title: "Sem depoimentos ou avaliações",
  passedTitle: "Tem depoimentos ou avaliações",
  whyItMatters:
    "A opinião de outros clientes ajuda quem ainda não conhece o negócio a confiar nele.",
  howToFix:
    "Mostre de dois a cinco depoimentos reais, com o nome de quem deu e a autorização da pessoa.",
});
