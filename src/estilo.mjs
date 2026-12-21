// Estilo único das postagens do grupo (pedido do Diego em 02/12/2026), no
// modelo do canal "Caçadores de Promoções": emoji do tipo de produto, nome,
// "DE x | POR y", cupom, "Compre aqui" e hashtag. Shopee, Mercado Livre e
// AliExpress usam este mesmo arquivo, e tudo vai para um tópico só.
import { readFileSync } from "node:fs";

export function semAcento(texto) {
  return String(texto || "").normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();
}

// Público do grupo: homens de 20 a 35 anos. A ordem importa: o primeiro que
// casar vence, então os mais específicos ficam em cima.
const TIPOS = [
  [/\bplacas? de video\b|\brtx ?\d|\bgtx ?\d|\bradeon\b|\brx ?\d{3,4}\b/, "🖥️", "placadevideo"],
  [/\bplacas?[ -]mae\b|\bmotherboard\b/, "🖥️", "placamae"],
  [/\bprocessador\b|\bryzen\b|\bcore i[3579]\b/, "⚡", "processador"],
  [/\bmemorias? ram\b|\bddr[345]\b/, "💾", "memoriaram"],
  [/\bssd\b|\bnvme\b|\bhd externo\b/, "💾", "ssd"],
  [/\bgabinete\b/, "🖥️", "gabinete"],
  [/\bfonte\b.*\b(\d{3,4} ?w|atx|80 ?plus)\b|\bfonte (atx|gamer|modular)\b/, "⚡", "fontepc"],
  [/\bwater ?cooler\b|\bcooler\b|\bair cooler\b/, "💧", "cooler"],
  [/\bcadeiras? gamer\b/, "🪑", "cadeiragamer"],
  [/\bmonitor\b/, "🖥️", "monitor"],
  [/\bnotebook\b|\bmacbook\b|\blaptop\b/, "💻", "notebook"],
  [/\bteclado\b/, "⌨️", "teclado"],
  [/\bmouse\b/, "🖱️", "mouse"],
  [/\bcontroles?\b|\bgamepad\b|\bjoystick\b|\bdualsense\b|\bvolante\b/, "🎮", "controle"],
  [/\bplaystation\b|\bps[45]\b|\bxbox\b|\bnintendo\b|\bswitch\b|\bconsoles?\b|\bsteam deck\b/, "🎮", "console"],
  [/\bjogos? (para |de )?(ps[345]|playstation|xbox|nintendo|switch|pc)\b|\bgames?\b/, "🎮", "games"],
  [/\bheadsets?\b|\bfones?\b|\bearbuds\b|\bairpods\b|\bheadphones?\b/, "🎧", "fone"],
  [/\bcaixas? de som\b|\bsoundbar\b|\bjbl\b|\bcaixa amplificada\b/, "🔊", "caixadesom"],
  [/\bsmartwatch\b|\brelogio inteligente\b|\bsmartband\b|\bapple watch\b|\bgalaxy watch\b|\bamazfit\b/, "⌚", "smartwatch"],
  [/\brelogios?\b/, "⌚", "relogio"],
  [/\btablet\b|\bipad\b|\bgalaxy tab\b/, "📱", "tablet"],
  [/\biphone\b|\bcelular\b|\bsmartphones?\b|\bgalaxy [asmz]\d|\bredmi\b|\bpoco\b|\bmotorola\b|\bmoto g\b|\bxiaomi\b/, "📱", "celular"],
  [/\bsmart tv\b|\btelevis|\btv \d|\b\d{2}" ?(polegadas)?\b.*\btv\b/, "📺", "smarttv"],
  [/\bprojetor\b/, "📽️", "projetor"],
  [/\broteador\b|\bmesh\b|\brepetidor\b/, "📶", "roteador"],
  [/\blavadoras? de alta pressao\b|\bwap\b|\bkarcher\b/, "🚿", "lavadoradealtapressao"],
  [/\bautomotiv\w*|\bvonixx\b|\bcarro\b|\bveicular\b|\bpneus?\b|\bmultimidia\b/, "🚗", "carro"],
  [/\bparafusadeira\b|\bfuradeira\b|\besmerilhadeira\b|\bferramentas?\b|\bmaleta\b/, "🔧", "ferramentas"],
  [/\bair ?fryer\b|\bfritadeira\b/, "🍟", "airfryer"],
  [/\bgeladeira\b|\brefrigerador\b|\bfrigobar\b/, "🧊", "geladeira"],
  [/\blava e seca\b|\bmaquina de lavar\b|\blavadora\b/, "🧺", "lavaeseca"],
  [/\bmicro-?ondas\b|\bforno\b|\bcooktop\b|\bfogao\b/, "🔥", "cozinha"],
  [/\baspirador\b/, "🧹", "aspirador"],
  [/\bar condicionado\b|\bventilador\b|\bclimatizador\b/, "❄️", "climatizacao"],
  [/\bbarbeador\b|\baparador\b|\bmaquina de (cortar|corte)\b|\bbarba\b/, "🪒", "barba"],
  [/\bperfumes?\b|\bcolonia\b/, "🧴", "perfume"],
  [/\bpower ?bank\b|\bcarregador\b|\bbateria portatil\b/, "🔋", "carregador"],
  [/\bmicrofones?\b/, "🎙️", "microfone"],
  [/\bring ?light\b|\btripe\b|\bgimbal\b|\bplaca de captura\b/, "📸", "criador"],
  [/\bpen ?drive\b|\bcartao (de )?memoria\b|\bmicro ?sd\b/, "💾", "armazenamento"],
  [/\bimpressoras?\b|\bmultifuncional\b/, "🖨️", "impressora"],
  [/\bnobreak\b|\bestabilizador\b/, "🔌", "energia"],
  [/\bdrones?\b/, "🚁", "drone"],
  [/\boculos (de )?(realidade virtual|vr)\b|\bmeta quest\b/, "🥽", "vr"],
  [/\bvitrola\b|\btoca[- ]discos\b|\bradio\b/, "📻", "som"],
  [/\bfechadura digital\b|\blampadas? (inteligente|smart|wi-?fi)\b|\btomada inteligente\b|\bcameras? de seguranca\b|\bcamera ip\b/, "🏠", "casainteligente"],
  [/\bcafeteira\b|\bliquidificador\b|\bpanela eletrica\b|\bsanduicheira\b|\bmixer\b|\bpurificador\b|\bchaleira eletrica\b/, "☕", "eletroportatil"],
  [/\bcamera\b|\bwebcam\b|\bgopro\b/, "📷", "camera"],
  [/\bkindle\b|\becho\b|\balexa\b|\bchromecast\b|\bfire tv\b|\btv box\b/, "📺", "streaming"],
];

// Acessório que só cita o aparelho ("forro para geladeira", "suporte de monitor").
const NAO_E_APARELHO = /^(\d+\/?)*\s*(pcs?|pecas?|kit de )?\s*(jogo de panelas?|panelas?|forros?|organizador|mochila|poltrona|cadeira (de )?(escritorio|jantar)|capa|suporte|pes? |almofada|adesivo|tapete)/;

export function tipoDe(titulo) {
  // O tipo vem no começo do título; no fim a loja cita "compatível com ...".
  const nome = semAcento(titulo).slice(0, 50);
  const achado = !NAO_E_APARELHO.test(nome) && TIPOS.find(([padrao]) => padrao.test(nome));
  return achado ? { emoji: achado[1], tag: achado[2], doPublico: true } : { emoji: "🔥", tag: "oferta", doPublico: false };
}

// O que não é para o grupo, nem em último caso (pedido de 02/12/2026: nada de
// roupa feminina, maquiagem, mercado e coisinha desnecessária).
const FORA = /\b(feminin[oa]s?|mulher(es)?|vestidos?|saias?|lingerie|sutia|calcinhas?|biquini|maquiagem|batom|blush|rimel|esmalte|unhas?|cilios|legging|salto|sandalias?|bolsas? feminina|brincos?|colar|pulseira feminina|infantil|bebe|fraldas?|chupeta|mamadeira|boneca|sabao|amaciante|detergente|desinfetante|papel higienico|alvejante|biscoito|bolacha|granola|chocolate|racao|capinha|capa protetora|pelicula|camisas?|camisetas?|regatas?|calcas?|bermudas?|shorts?|jaquetas?|moletons?|casacos?|blusas?|cuecas?|meias?|bones?|mochilas?|chinelos?|tenis|sapatos?|sapatenis|botas?|bolsas?|carteiras? masculina|roupas?|pijamas?|vestuario|cintos?|oculos de sol|brinquedos?|toys|boneco|pelucia|fantasia)\b/;

export function foraDoPublico(titulo) {
  return FORA.test(semAcento(titulo));
}

// Do público: tem tipo conhecido e não é coisa que ficou de fora.
export function doPublico(titulo) {
  return !foraDoPublico(titulo) && tipoDe(titulo).doPublico;
}

function reais(valor) {
  const numero = Number(valor);
  const inteiro = Math.abs(numero - Math.round(numero)) < 0.005;
  return `R$ ${numero.toLocaleString("pt-BR", { minimumFractionDigits: inteiro ? 0 : 2, maximumFractionDigits: 2 })}`;
}

export function escapeHtml(texto) {
  return String(texto).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
}

// Cupom da loja que vale para este preço (data/cupons.json, o mesmo do site).
export function cupomDaLoja(loja, preco, fonte = "") {
  let lista = [];
  try { lista = JSON.parse(readFileSync(new URL("../data/cupons.json", import.meta.url), "utf8")); } catch { return null; }
  const agora = Date.now();
  const validos = lista.filter((c) => c?.loja === loja && !c.soLista && (c.codigo || c.link)
    && (!c.inicio || Date.parse(c.inicio) <= agora) && (!c.fim || Date.parse(c.fim) > agora)
    && Number(preco) >= Number(c.precoMinimo || 0)
    && (!c.fontes?.length || c.fontes.includes(fonte)));
  // Primeiro o que tem código (o leitor copia), depois o maior mínimo (cupom maior).
  validos.sort((a, b) => Boolean(b.codigo) - Boolean(a.codigo) || Number(b.precoMinimo || 0) - Number(a.precoMinimo || 0));
  return validos[0] || null;
}

const NOME_DA_LOJA = { shopee: "Shopee", mercadolivre: "Mercado Livre", aliexpress: "AliExpress", amazon: "Amazon" };
// Pedido de 21/12/2026: a loja tem que saltar aos olhos, na primeira linha.
const NA_LOJA = { shopee: "na Shopee", mercadolivre: "no Mercado Livre", amazon: "na Amazon", aliexpress: "no AliExpress" };
const CABECALHO = { shopee: "🟠 <b>SHOPEE</b>", mercadolivre: "🟡 <b>MERCADO LIVRE</b>", amazon: "⚫ <b>AMAZON</b>", aliexpress: "🔴 <b>ALIEXPRESS</b>" };
const SITE = "https://diegola.com.br/promocoes/";

// Monta a legenda em HTML (parse_mode HTML no Telegram).
// cupom: { codigo?, link?, texto? } ; extras: linhas curtas opcionais.
export function legenda({ titulo, preco, precoDe, link, loja, cupom, comCupom, extras = [] }) {
  const { emoji, tag } = tipoDe(titulo);
  const desconto = precoDe > preco ? Math.round((1 - preco / precoDe) * 100) : 0;
  const linhaPreco = desconto >= 5 && desconto < 95
    ? `🔥 DE <s>${reais(precoDe)}</s> | POR <b>${reais(preco)}</b> (-${desconto}%)`
    : `💵 <b>${reais(preco)}</b>`;
  const linhas = [CABECALHO[loja] || "🛍️ <b>OFERTA</b>", "", `${emoji} <b>${escapeHtml(String(titulo).replace(/\s+/g, " ").trim())}</b>`, "", linhaPreco];
  if (comCupom) linhas.push(`💰 Com o cupom sai por <b>${reais(comCupom)}</b>`);
  if (cupom?.codigo) linhas.push(`🎟️ Cupom aqui: <code>${escapeHtml(cupom.codigo)}</code>${cupom.texto ? ` (${escapeHtml(cupom.texto)})` : ""}`);
  else if (cupom?.link) linhas.push(`🎟️ <a href="${escapeHtml(cupom.link)}">Cupom aqui</a>${cupom.texto ? ` (${escapeHtml(cupom.texto)})` : ""}`);
  linhas.push(...extras.filter(Boolean));
  // Link curto aparece inteiro, como no modelo; link comprido vira texto clicável.
  const visivel = link.length <= 45 ? escapeHtml(link) : `abrir ${NA_LOJA[loja] || "no site"}`;
  linhas.push("", `🛒 Comprar ${NA_LOJA[loja] || "na loja"}: <a href="${escapeHtml(link)}">${visivel}</a>`, "", `#${tag} #${loja}`, "", `🔔 Mais ofertas: <a href="${SITE}">diegola.com.br/promocoes</a>`);
  return linhas.join("\n");
}
