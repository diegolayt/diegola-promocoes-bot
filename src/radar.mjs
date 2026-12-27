// Radar dos concorrentes (pedido do Diego em 21/12/2026).
// Lê os maiores canais públicos de promoção de eletrônicos do Telegram
// (t.me/s/...), acha as ofertas e cupons de Mercado Livre, Shopee e Amazon
// do nicho do grupo e reposta com o NOSSO link de afiliado. Nunca repassa o
// link do concorrente.
//   Amazon: o link curto deles leva ao produto; trocamos pela nossa tag.
//   Shopee: link de produto vira nosso link curto; se não der, procura o
//           mesmo produto na API de afiliados pelo nome e preço.
//   Mercado Livre: o ML barra robô, então a oferta vai para a fila
//           data/radar-ml.json; a tarefa da vitrine do ML (navegador logado)
//           gera o nosso link e grava data/radar-ml-prontos.json, que este
//           script publica na rodada seguinte.
//   Cupons dos três: código + regra + nosso link.
// Roda junto do fluxo "eletronicos" (npm run publish-reserved), a cada 15 min.
//   node src/radar.mjs --dry-run   mostra o que publicaria, sem enviar nada
import { createHash } from "node:crypto";
import { readFile, writeFile } from "node:fs/promises";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { legenda, doPublico, foraDoPublico, escapeHtml, semAcento } from "./estilo.mjs";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const STATE = join(root, "data", "radar.json");
const FILA_ML = join(root, "data", "radar-ml.json");
const PRONTOS_ML = join(root, "data", "radar-ml-prontos.json");
// O site (diegola.com.br/promocoes) lê este arquivo: é a vitrine da Amazon e
// do ML enquanto o navegador do app não abre essas lojas (bloqueadas desde dez/2026).
const FEED = join(root, "data", "feed.radar.json");
const DRY = process.argv.includes("--dry-run");
const FORCAR = process.argv.includes("--force");

if (!DRY && !FORCAR && process.env.STATE_NAMESPACE !== "eletronicos") process.exit(0);

// Os maiores canais de eletrônicos/hardware/cupons do Brasil (conferidos em 21/12/2026).
const CANAIS = [
  "pcdofafapromo", "LaPromotion", "tecnoarthardware", "nerdofertas", "peperaiohardware",
  "ofertasadrenaline", "zFinnY", "wolf_ofertas", "HardTecPromocoes", "guigatudo",
  "promotop", "techdealsbra", "dantechofertas", "cpromos", "loukosporandroid",
  "CuponsCupomBR", "cupombr", "LinksBrazil",
];
const IDADE_MAX_MS = 2 * 3600e3;   // só oferta postada nas últimas 2 horas
const PRODUTOS_POR_RODADA = 1;
const CUPONS_POR_RODADA = 1;
const REPETIR_DEPOIS_MS = 3 * 24 * 3600e3;
const AMAZON_TAG = "diegola00-20";
const ML_AFILIADO = "matt_word=badi2572923&matt_tool=94282801";
const UA = { "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124 Safari/537.36", "Accept-Language": "pt-BR,pt;q=0.9" };
const NOME = { shopee: "Shopee", mercadolivre: "Mercado Livre", amazon: "Amazon" };
const NA = { shopee: "na Shopee", mercadolivre: "no Mercado Livre", amazon: "na Amazon" };
const CABECALHO = { shopee: "🟠 <b>SHOPEE</b>", mercadolivre: "🟡 <b>MERCADO LIVRE</b>", amazon: "⚫ <b>AMAZON</b>" };
const SITE = "https://diegola.com.br/promocoes/";

const lerJson = async (p, padrao) => { try { return JSON.parse(await readFile(p, "utf8")); } catch { return padrao; } };
const hash = (t) => createHash("sha256").update(String(t)).digest("hex").slice(0, 16);
const decode = (html) => html
  .replace(/<br\s*\/?>/gi, "\n").replace(/<[^>]+>/g, "")
  .replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(Number(n)))
  .replace(/&#x([0-9a-f]+);/gi, (_, n) => String.fromCodePoint(parseInt(n, 16)))
  .replace(/&quot;/g, '"').replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&nbsp;/g, " ").replace(/&amp;/g, "&");
const semEmoji = (t) => t.replace(/[\p{Extended_Pictographic}\u{FE0F}\u{200D}\u{20E3}]/gu, "").replace(/\s+/g, " ").trim();
const dinheiro = (t) => Number(String(t).replace(/\./g, "").replace(",", "."));
const reais = (v) => `R$ ${Number(v).toLocaleString("pt-BR", { minimumFractionDigits: Number.isInteger(Number(v)) ? 0 : 2, maximumFractionDigits: 2 })}`;

// ---------- leitura dos canais ----------
async function mensagensDo(canal) {
  try {
    const html = await (await fetch(`https://t.me/s/${canal}`, { headers: UA })).text();
    return html.split('<div class="tgme_widget_message_wrap').slice(1).map((parte) => {
      const corpo = parte.match(/<div class="tgme_widget_message_text[^>]*>([\s\S]*?)<\/div>/)?.[1] || "";
      return {
        canal,
        id: parte.match(/data-post="[^"/]+\/(\d+)"/)?.[1],
        data: Date.parse(parte.match(/datetime="([^"]+)"/)?.[1] || ""),
        texto: decode(corpo),
        links: [...corpo.matchAll(/href="(https?:\/\/[^"]+)"/g)].map((m) => m[1].replace(/&amp;/g, "&")).filter((l) => !/t\.me\//.test(l)),
        foto: parte.match(/tgme_widget_message_photo_wrap[^>]*background-image:url\('([^']+)'\)/)?.[1] || null,
      };
    }).filter((m) => m.id && m.texto);
  } catch (erro) {
    console.log(`  ${canal}: falhou (${erro.message})`);
    return [];
  }
}

function lojaDe(msg) {
  const links = msg.links.join(" ");
  if (/amzn\.|amazon\.|link\.amazon|-Amazon\b/i.test(links)) return "amazon";
  if (/shopee|shope\.ee/i.test(links)) return "shopee";
  if (/meli\.la|mercadolivre|mercadolibre/i.test(links)) return "mercadolivre";
  const t = semAcento(msg.texto);
  if (/aliexpress|magalu|kabum|terabyte|pichau|casas bahia|americanas|carrefour/.test(t)) return null;
  if (/\bamazon\b/.test(t)) return "amazon";
  if (/\bshopee\b/.test(t)) return "shopee";
  if (/mercado ?livre|\bmeli\b/.test(t)) return "mercadolivre";
  return null;
}

const NAO_E_CODIGO = new Set(["SHOPEE", "AMAZON", "MERCADO", "LIVRE", "CUPOM", "CUPONS", "OFF", "APP", "PIX", "FRETE", "GRATIS", "PRIME", "LIMITE", "ATIVE", "RESGATE", "NOVO", "NOVOS", "LINK", "AQUI", "COMPRE", "OFERTA", "BRASIL", "SELECIONADOS", "ACABA", "RAPIDO", "ESGOTA", "DIGITAVEL", "MAGALU", "MELI", "HOJE", "LEIA", "TUDO", "FULL", "USE", "ANUNCIO"]);
function cuponsDo(texto) {
  const achados = [];
  for (const linha of texto.split("\n")) {
    if (!/cupo|off|c[oó]digo|use/i.test(linha) && !/🎟/.test(linha)) continue;
    for (const [, cod] of linha.matchAll(/\b([A-Z0-9]{5,20})\b/g)) {
      const limpo = semAcento(cod).toUpperCase();
      if (NAO_E_CODIGO.has(limpo) || !/[A-Z]/.test(cod) || /^\d+$/.test(cod)) continue;
      if (!/\d/.test(cod) && cod.length < 6) continue;
      // Sem número, só vale se vier logo depois de "cupom:", ":" ou 🎟 (senão é palavra como PERFUMES).
      if (!/\d/.test(cod) && (!new RegExp(`(?:[:🎟️]|cupom:?|c[oó]digo:?)\\s*${cod}\\b`, "iu").test(linha) || new RegExp(`${cod}\\s*:`).test(linha))) continue;
      if (/^R?\d+(OFF)?$/.test(cod) || /^MLB\d/.test(cod) || /^B0[A-Z0-9]{8}$/.test(cod)) continue;
      achados.push(cod);
    }
  }
  return [...new Set(achados)];
}

function regraDoCupom(texto, codigo) {
  const linhas = texto.split("\n").map(semEmoji).filter(Boolean);
  const comOff = linhas.find((l) => /off|desconto|%/i.test(l) && /R\$|%/.test(l)) || linhas.find((l) => l.includes(codigo)) || "";
  return comOff.replace(codigo, "").replace(/[:\-–|]\s*[A-Z0-9]{5,20}\s*$/, "").replace(/[:\-–|]+\s*$/, "").replace(/^(novo )?cupo(m|ns)( de desconto)?( (mercado livre|shopee|amazon))?:?\s*/i, "").trim().slice(0, 90);
}

function tituloDo(texto) {
  const linhas = texto.split("\n").map(semEmoji).filter((l) => l.length >= 10 && !/^(r\$|de |por |pre[cç]o|compre|link|cupom|https?:)/i.test(l) && !/https?:\/\//.test(l));
  let achado = linhas.find((l) => doPublico(l) && !foraDoPublico(l));
  if (!achado) return null;
  achado = achado.replace(/\s+(por|de)\s*:?\s*R\$\s*[\d.,]+.*$/i, "").trim();
  // Título de anúncio da Amazon vem enorme; corta na primeira vírgula/traço depois de 45 letras.
  if (achado.length <= 90) return achado;
  const corte = achado.slice(45).search(/[,|–-]/);
  return (corte >= 0 && corte < 45 ? achado.slice(0, 45 + corte) : achado.slice(0, 90).replace(/\s+\S*$/, "")).trim();
}

function precosDo(texto) {
  let preco = null, precoDe = null;
  const de = texto.match(/\bde:?\s*R\$\s*([\d.]+(?:,\d{2})?)/i);
  for (const linha of texto.split("\n")) {
    if (/off|limite|acima de|a partir de|cashback|parcela|\d+x|cada\)/i.test(linha) && !/por|pre[cç]o|💰/i.test(linha)) continue;
    const valores = [...linha.matchAll(/R\$\s*([\d.]+(?:,\d{2})?)/g)].map((m) => dinheiro(m[1])).filter((v) => v >= 5);
    if (!valores.length) continue;
    const v = Math.min(...valores);
    if (/por|pre[cç]o|pix|vista|💰|🔥|sai/i.test(linha)) { preco = preco ? Math.min(preco, v) : v; } else if (preco === null) preco = v;
  }
  if (de && preco && dinheiro(de[1]) > preco) precoDe = dinheiro(de[1]);
  return { preco, precoDe };
}

// Chave de nome: as 6 primeiras palavras que importam, para juntar o mesmo
// produto postado por canais diferentes.
const chaveDoNome = (titulo) => semAcento(titulo).replace(/[^a-z0-9 ]/g, " ").split(/\s+/).filter((p) => p.length > 2 && !/^(com|para|sem|por|the|and|kit)$/.test(p)).slice(0, 6).sort().join("-");

// ---------- links ----------
async function resolver(url) {
  let atual = url;
  for (let i = 0; i < 8; i++) {
    if (/amazon\.com\.br\/.*(?:dp|gp\/product)\/[A-Z0-9]{10}/i.test(atual) || /shopee\.com\.br\/(?:product\/\d+\/\d+|.*-i\.\d+\.\d+)/.test(atual) || /mercadolivre\.com\.br\/gz\//.test(atual)) return atual;
    let r;
    try { r = await fetch(atual, { redirect: "manual", headers: UA, signal: AbortSignal.timeout(10000) }); } catch { return atual; }
    const destino = r.headers.get("location");
    if (!destino) {
      if (r.status === 200 && !/amazon\.com\.br|shopee\.com\.br/.test(atual)) {
        const html = await r.text();
        const meta = html.match(/http-equiv=["']refresh["'][^>]*url=([^"'>]+)/i)?.[1] || html.match(/window\.location(?:\.href)?\s*=\s*["']([^"']+)/)?.[1];
        if (meta) { atual = new URL(meta.replace(/&amp;/g, "&"), atual).href; continue; }
      }
      return atual;
    }
    atual = new URL(destino, atual).href;
  }
  return atual;
}

function chavesShopee() {
  return { id: process.env.SHOPEE_APP_ID, secret: process.env.SHOPEE_SECRET };
}

async function shopeeApi(payload) {
  const { id, secret } = chavesShopee();
  if (!id || !secret) return null;
  const ts = Math.floor(Date.now() / 1000).toString();
  const assinatura = createHash("sha256").update(`${id}${ts}${payload}${secret}`).digest("hex");
  try {
    const r = await fetch("https://open-api.affiliate.shopee.com.br/graphql", {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: `SHA256 Credential=${id},Timestamp=${ts},Signature=${assinatura}` },
      body: payload,
    });
    return await r.json();
  } catch { return null; }
}

async function linkCurtoShopee(url) {
  const json = await shopeeApi(JSON.stringify({ query: `mutation { generateShortLink(input: { originUrl: ${JSON.stringify(url)}, subIds: ["radar"] }) { shortLink } }` }));
  return json?.data?.generateShortLink?.shortLink || null;
}

async function buscaShopee(titulo, preco) {
  const palavras = semAcento(titulo).replace(/[^a-z0-9 ]/g, " ").split(/\s+/).filter((p) => p.length > 1).slice(0, 7);
  const query = `query R($keyword: String!) { productOfferV2(keyword: $keyword, sortType: 2, page: 1, limit: 20) { nodes { itemId productName imageUrl offerLink priceMin priceMax priceDiscountRate ratingStar sales } } }`;
  const json = await shopeeApi(JSON.stringify({ query, variables: { keyword: palavras.join(" ") } }));
  const nos = json?.data?.productOfferV2?.nodes || [];
  const alvo = new Set(palavras.filter((p) => p.length > 2));
  let melhor = null;
  for (const n of nos) {
    const nome = new Set(semAcento(n.productName).replace(/[^a-z0-9 ]/g, " ").split(/\s+/));
    const parecido = [...alvo].filter((p) => nome.has(p)).length / (alvo.size || 1);
    const valor = Number(n.priceMin || n.priceMax);
    if (parecido < 0.6 || (preco && Math.abs(valor - preco) / preco > 0.15)) continue;
    if (!melhor || parecido > melhor.parecido) melhor = { ...n, parecido, valor };
  }
  return melhor;
}

// Leva o link do concorrente ao produto e devolve o NOSSO link.
async function nossoLink(loja, links, titulo, preco) {
  const candidatos = links.filter((l) => loja === "amazon" ? /amzn|amazon|aoferta|link\.|bit\.ly|tidd/i.test(l) : loja === "shopee" ? /shopee|shope\.ee/i.test(l) : /meli\.la|mercadolivre/i.test(l));
  if (loja === "amazon") {
    for (const l of candidatos.slice(0, 3)) {
      const fim = await resolver(l);
      const asin = fim.match(/(?:dp|gp\/product)\/([A-Z0-9]{10})/i)?.[1];
      if (asin) return { link: `https://www.amazon.com.br/dp/${asin}?tag=${AMAZON_TAG}`, chave: `amz:${asin}` };
    }
    return null;
  }
  if (loja === "shopee") {
    for (const l of candidatos.slice(0, 3)) {
      const fim = await resolver(l);
      const m = fim.match(/-i\.(\d+)\.(\d+)/) || fim.match(/product\/(\d+)\/(\d+)/);
      if (m) {
        const curto = await linkCurtoShopee(`https://shopee.com.br/product/${m[1]}/${m[2]}`);
        if (curto) return { link: curto, chave: `shp:${m[2]}` };
      }
    }
    const achado = titulo && await buscaShopee(titulo, preco);
    if (achado) return { link: achado.offerLink, chave: `shp:${achado.itemId}`, foto: achado.imageUrl, preco: achado.valor };
    return null;
  }
  return null;
}

// Confere o endereço de verdade: "https://golpe.com/?x=amazon.com.br" contém o nome da loja, mas não é dela.
function ehDaLoja(url, dominio) {
  try {
    const { protocol, hostname } = new URL(url);
    return /^https?:$/.test(protocol) && (hostname === dominio || hostname.endsWith(`.${dominio}`));
  } catch { return false; }
}

async function linkDoCupom(loja, links) {
  if (loja === "mercadolivre") return `https://www.mercadolivre.com.br/cupons?${ML_AFILIADO}`;
  if (loja === "amazon") {
    for (const l of links.slice(0, 2)) {
      const fim = await resolver(l);
      if (ehDaLoja(fim, "amazon.com.br")) {
        const u = new URL(fim);
        ["tag", "linkCode", "ref_", "ascsubtag", "creative", "camp"].forEach((p) => u.searchParams.delete(p));
        u.searchParams.set("tag", AMAZON_TAG);
        return u.toString();
      }
    }
    return `https://www.amazon.com.br/promocoes?tag=${AMAZON_TAG}`;
  }
  for (const l of links.filter((x) => /shopee|shope\.ee/.test(x)).slice(0, 2)) {
    const fim = await resolver(l);
    if (ehDaLoja(fim, "shopee.com.br")) {
      const u = new URL(fim);
      const curto = await linkCurtoShopee(`${u.origin}${u.pathname}`);
      if (curto) return curto;
    }
  }
  return await linkCurtoShopee("https://shopee.com.br/user/voucher-wallet") || "https://shopee.com.br/user/voucher-wallet";
}

// ---------- Telegram ----------
async function enviar({ texto, foto, botao, link }) {
  if (DRY) { console.log("\n----- PUBLICARIA -----\n" + texto.replace(/<[^>]+>/g, "") + (foto ? `\n[foto] ${foto}` : "")); return true; }
  const token = process.env.TELEGRAM_BOT_TOKEN, chat = process.env.TELEGRAM_CHAT_ID;
  const base = { chat_id: chat, parse_mode: "HTML", reply_markup: { inline_keyboard: [[{ text: botao, url: link }]] } };
  if (foto) {
    // A foto do CDN do Telegram (telesco.pe) o próprio Telegram não baixa por URL;
    // então baixamos aqui e mandamos o arquivo.
    try {
      const img = await fetch(foto, { headers: UA, signal: AbortSignal.timeout(15000) });
      if (img.ok) {
        const form = new FormData();
        form.append("chat_id", String(chat));
        form.append("parse_mode", "HTML");
        form.append("caption", texto);
        form.append("reply_markup", JSON.stringify(base.reply_markup));
        form.append("photo", new Blob([await img.arrayBuffer()], { type: img.headers.get("content-type") || "image/jpeg" }), "oferta.jpg");
        const r = await fetch(`https://api.telegram.org/bot${token}/sendPhoto`, { method: "POST", body: form });
        if (r.ok) return true;
        console.log("Foto recusada:", r.status, (await r.text()).slice(0, 150));
      }
    } catch (erro) { console.log("Foto falhou:", erro.message); }
  }
  const r = await fetch(`https://api.telegram.org/bot${token}/sendMessage`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ ...base, text: texto, link_preview_options: { is_disabled: true } }) });
  if (!r.ok) console.log("Telegram recusou:", r.status, (await r.text()).slice(0, 200));
  return r.ok;
}

function textoDoCupom({ loja, codigo, regra }) {
  return [
    CABECALHO[loja], "",
    `🎟️ <b>CUPOM: <code>${escapeHtml(codigo)}</code></b>`,
    regra ? `💸 ${escapeHtml(regra)}` : "",
    "⏰ Vale hoje ou enquanto durar. Toque no código para copiar.",
    "", `#cupom #${loja}`, "", `🔔 Mais ofertas: <a href="${SITE}">diegola.com.br/promocoes</a>`,
  ].filter((l, i, a) => l !== "" || a[i - 1] !== "").join("\n");
}

// ---------- rodada ----------
const estado = await lerJson(STATE, { postados: {} });
const agora = Date.now();
for (const [k, t] of Object.entries(estado.postados)) if (agora - Date.parse(t) > 7 * 24 * 3600e3) delete estado.postados[k];
const jaFoi = (k) => estado.postados[k] && agora - Date.parse(estado.postados[k]) < REPETIR_DEPOIS_MS;
const marcar = (k) => { estado.postados[k] = new Date().toISOString(); };
const feed = (await lerJson(FEED, [])).filter((o) => agora - Date.parse(o.publicadoEm) < 72 * 3600e3);
const noSite = ({ chave, loja, titulo, foto, preco, precoDe, link }) => {
  const quando = new Date().toISOString();
  feed.unshift({ id: `radar-${chave}`, loja, titulo, imagem: foto || null, preco, precoDe: precoDe || null, link, precoEm: quando, publicadoEm: quando, fonte: "radar" });
};

const todas = (await Promise.all(CANAIS.map(mensagensDo))).flat().filter((m) => agora - m.data < IDADE_MAX_MS);
console.log(`Radar: ${todas.length} posts das últimas 2h em ${CANAIS.length} canais.`);

const produtos = new Map();
const cupons = new Map();
for (const msg of todas) {
  const loja = lojaDe(msg);
  if (!loja) continue;
  const titulo = tituloDo(msg.texto);
  const { preco, precoDe } = precosDo(msg.texto);
  const codigos = cuponsDo(msg.texto);
  if (titulo && preco) {
    const chave = `${loja}:${chaveDoNome(titulo)}`;
    const atual = produtos.get(chave) || { loja, titulo, preco, precoDe, cupom: codigos[0] || null, regraCupom: codigos[0] ? regraDoCupom(msg.texto, codigos[0]) : "", links: [], foto: msg.foto, canais: new Set(), data: msg.data };
    atual.canais.add(msg.canal);
    atual.links.push(...msg.links);
    atual.preco = Math.min(atual.preco, preco);
    if (precoDe && (!atual.precoDe || precoDe > atual.precoDe)) atual.precoDe = precoDe;
    if (!atual.foto) atual.foto = msg.foto;
    produtos.set(chave, atual);
  } else if (codigos.length && /cupo/i.test(msg.texto)) {
    for (const codigo of codigos.slice(0, 3)) {
      const chave = `cup:${loja}:${codigo}`;
      const atual = cupons.get(chave) || { loja, codigo, regra: regraDoCupom(msg.texto, codigo), links: [], canais: new Set() };
      atual.canais.add(msg.canal);
      atual.links.push(...msg.links);
      cupons.set(chave, atual);
    }
  }
}

// Mais canais postando = oferta mais quente. Depois: com cupom, maior desconto.
// Perfume e barbeador entram, mas por último (o Diego acha pouco interessante).
const nota = (p) => p.canais.size * 10 + (p.cupom ? 5 : 0) + (p.precoDe ? Math.min(30, Math.round((1 - p.preco / p.precoDe) * 100)) / 3 : 0)
  - (/perfume|colonia|barbeador|aparador|barba/i.test(semAcento(p.titulo)) ? 12 : 0);
const fila = [...produtos.entries()].filter(([k]) => !jaFoi(k)).sort((a, b) => nota(b[1]) - nota(a[1]));
console.log(`Produtos do nicho: ${produtos.size} (${fila.length} novos). Cupons: ${cupons.size}.`);
if (DRY) {
  for (const [, p] of fila) console.log(`  [${p.loja.slice(0, 6)}] ${String(Math.round(nota(p))).padStart(3)} ${reais(p.preco).padEnd(12)} ${p.canais.size} canal(is) ${p.cupom ? "cupom " + p.cupom : ""} | ${p.titulo.slice(0, 70)}`);
  for (const [, c] of cupons) console.log(`  [cupom ${c.loja}] ${c.codigo} (${c.canais.size}) ${c.regra}`);
}

// Mercado Livre: vai para a fila do navegador logado.
const filaMl = (await lerJson(FILA_ML, [])).filter((x) => agora - Date.parse(x.achadoEm) < 6 * 3600e3);
for (const [chave, p] of fila.filter(([, p]) => p.loja === "mercadolivre")) {
  if (filaMl.some((x) => x.chave === chave)) continue;
  filaMl.push({ chave, titulo: p.titulo, preco: p.preco, precoDe: p.precoDe, cupom: p.cupom, regraCupom: p.regraCupom, foto: p.foto, links: [...new Set(p.links)].filter((l) => /meli\.la|mercadolivre/.test(l)).slice(0, 2), canais: [...p.canais], achadoEm: new Date().toISOString() });
}

let publicados = 0;
// 1) Mercado Livre que o navegador já converteu.
const prontos = await lerJson(PRONTOS_ML, []);
for (const p of prontos) {
  if (publicados >= PRODUTOS_POR_RODADA) break;
  if (p.publicado || jaFoi(p.chave) || !p.link || agora - Date.parse(p.prontoEm || p.achadoEm || 0) > 8 * 3600e3) continue;
  const ok = await enviar({
    texto: legenda({ titulo: p.titulo, preco: p.preco, precoDe: p.precoDe, link: p.link, loja: "mercadolivre", cupom: p.cupom && { codigo: p.cupom, texto: p.regraCupom } }),
    foto: p.foto, botao: "🛒 Comprar no Mercado Livre", link: p.link,
  });
  if (ok) { p.publicado = true; marcar(p.chave); publicados++; noSite({ ...p, loja: "mercadolivre" }); }
}
// 2) Amazon e Shopee direto.
for (const [chave, p] of fila) {
  if (publicados >= PRODUTOS_POR_RODADA) break;
  if (p.loja === "mercadolivre") continue;
  const nosso = await nossoLink(p.loja, [...new Set(p.links)], p.titulo, p.preco);
  if (!nosso) { console.log(`  sem link nosso: ${p.titulo.slice(0, 60)}`); marcar(chave); continue; }
  if (jaFoi(nosso.chave)) { marcar(chave); continue; }
  const ok = await enviar({
    texto: legenda({ titulo: p.titulo, preco: nosso.preco || p.preco, precoDe: p.precoDe, link: nosso.link, loja: p.loja, cupom: p.cupom && { codigo: p.cupom, texto: p.regraCupom } }),
    foto: nosso.foto || p.foto, botao: `🛒 Comprar ${NA[p.loja]}`, link: nosso.link,
  });
  if (ok) {
    marcar(chave); marcar(nosso.chave); publicados++;
    noSite({ chave: nosso.chave, loja: p.loja, titulo: p.titulo, foto: nosso.foto || p.foto, preco: nosso.preco || p.preco, precoDe: p.precoDe, link: nosso.link });
  }
}
// 3) Cupom mais repetido entre os canais.
let cuponsPublicados = 0;
for (const [chave, c] of [...cupons.entries()].filter(([k]) => !jaFoi(k)).sort((a, b) => b[1].canais.size - a[1].canais.size)) {
  if (cuponsPublicados >= CUPONS_POR_RODADA) break;
  const link = await linkDoCupom(c.loja, [...new Set(c.links)]);
  const ok = await enviar({ texto: textoDoCupom(c), botao: `🎟️ Pegar cupom ${NA[c.loja]}`, link });
  if (ok) { marcar(chave); cuponsPublicados++; }
}

console.log(`Publicados: ${publicados} produto(s), ${cuponsPublicados} cupom(ns). Fila do ML: ${filaMl.length}.`);
if (!DRY) {
  await writeFile(STATE, JSON.stringify(estado, null, 1) + "\n");
  await writeFile(FILA_ML, JSON.stringify(filaMl, null, 1) + "\n");
  await writeFile(FEED, JSON.stringify(feed.slice(0, 400), null, 1) + "\n");
  if (prontos.length) await writeFile(PRONTOS_ML, JSON.stringify(prontos.filter((p) => !p.publicado && agora - Date.parse(p.prontoEm || p.achadoEm || 0) < 8 * 3600e3), null, 1) + "\n");
}
