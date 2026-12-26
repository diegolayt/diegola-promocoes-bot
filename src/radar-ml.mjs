// Ofertas de Mercado Livre achadas pelo radar (src/radar.mjs) nos grupos.
// O preço vem do post do grupo. O produto é localizado na busca oficial do
// catálogo (/products/search), que responde para esta aplicação, e o link
// publicado é sempre o nosso, montado a partir do código do produto.
// Só passa quando marca, modelo e capacidade batem: na dúvida, fica de fora.
import { readFile } from "node:fs/promises";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { semAcento } from "./estilo.mjs";

const FILA = join(dirname(fileURLToPath(import.meta.url)), "..", "data", "radar-ml.json");
// Preço de post antigo já pode ter mudado.
const IDADE_MAX_MS = 3 * 3_600_000;
const BUSCAS_POR_RODADA = 10;
const LOCALIZADAS_POR_RODADA = 5;

// Palavras que mudam o produto: se um lado tem e o outro não, não é o mesmo.
const MUDA_O_PRODUTO = ["pro", "max", "plus", "ultra", "mini", "lite", "slim", "fe", "ti", "super", "xt", "xtx", "air", "kit", "combo", "buds", "watch", "capa", "pelicula", "suporte", "cabo", "usado", "recondicionado", "seminovo", "controle", "oled", "wifi", "ii", "iii", "x3d"];
const CORES = ["preto", "branco", "bege", "azul", "rosa", "verde", "cinza", "vermelho", "prata", "dourado", "roxo", "violeta", "laranja", "amarelo"];
const ENFEITE = new Set("com para sem por de do da dos das em no na os as um uma ao e o a gamer novo nova original oferta promocao cor preto branco bege azul rosa verde cinza vermelho prata dourado roxo glacial smartphone celular aparelho dual sim desbloqueado ram ios android bluetooth tela hd full nativo prova ip68 edition edicao nacional garantia portatil universal".split(" "));

function normal(texto) {
  return semAcento(String(texto || "")).toLowerCase()
    .replace(/(\d)[.](\d{3})\b/g, "$1$2")          // 20.000 -> 20000
    .replace(/\d+[.,]\d+\s*(ghz|mhz|hz|w|a|v|mm|pol|polegadas|")?/g, " ") // 3.6GHz, 6,3"
    .replace(/\b\d+\s*em\s*\d+\b/g, " ")
    .replace(/\b(\d+)\s*(gb|tb|mah)\b/g, "$1$2")
    .replace(/\b\d+\s*-?\s*(core|cores|nucleos|threads|hz|mhz|ghz|w|v|mp|g|h|horas|mm|ms|dpi|meses|anos)\b/g, " ")
    .replace(/\bios\s*\d+/g, " ")
    .replace(/\bwi-fi\b/g, "wifi")
    .replace(/\bgddr\d\w*/g, " ")
    .replace(/[^a-z0-9]+/g, " ").trim();
}

const capacidade = (t, un) => Math.max(0, ...[...t.matchAll(/\b(\d+)(gb|tb|mah)\b/g)]
  .filter((m) => (un === "mah") === (m[2] === "mah")).map((m) => Number(m[1]) * (m[2] === "tb" ? 1000 : 1)));

// Devolve null quando não dá para garantir que é o mesmo produto.
export function semelhanca(tituloDoPost, nomeDoCatalogo) {
  const a = normal(tituloDoPost), b = normal(nomeDoCatalogo);
  const pa = new Set(a.split(" ")), pb = new Set(b.split(" "));
  for (const p of MUDA_O_PRODUTO) if (pa.has(p) !== pb.has(p)) return null;
  for (const un of ["gb", "mah"]) if (capacidade(a, un) !== capacidade(b, un)) return null;
  // Número e código de modelo do post têm de estar no catálogo (e junto: "b550m" = "b550m-plus").
  // "5500" não vale por "5500gt": o código tem de fechar em palavra inteira.
  const tb = b.split(" ");
  const junta = (cod) => tb.some((_, i) => [1, 2, 3].some((n) => tb.slice(i, i + n).join("") === cod));
  const codigos = [...pa].filter((p) => /\d/.test(p) && !/(gb|tb|mah)$/.test(p) && !/^20[2-3]\d$/.test(p) && ![...pa].some((c) => c !== p && /^[a-z]+\d+$/.test(c) && p.startsWith(c)));
  if (codigos.some((p) => !(pb.has(p) || junta(p)))) return null;
  // Modelo do catálogo que o post não cita também derruba (RTX 5070 x RTX 5060).
  const modelosB = [...pb].filter((p) => /^(?=.*\d)[a-z0-9]{3,}$/.test(p) && !/(gb|tb|mah)$/.test(p) && !/^20[2-3]\d$/.test(p));
  const juntoA = a.replace(/ /g, "");
  if (codigos.length && /^\d{4}$/.test(codigos.find((p) => /^\d{4}$/.test(p)) || "") && modelosB.some((p) => /^\d{4}$/.test(p) && !juntoA.includes(p))) return null;
  const palavras = [...pa].filter((p) => p.length > 2 && !/\d/.test(p) && !ENFEITE.has(p));
  // Sem código de modelo, o nome precisa bater quase inteiro.
  if (palavras.length + codigos.length < 2) return null;
  const batem = palavras.filter((p) => pb.has(p)).length / (palavras.length || 1);
  if (batem < (codigos.length ? 0.6 : 0.85)) return null;
  // Cores diferentes, quando os dois lados dizem a cor, são outro anúncio.
  const cores = (t) => CORES.filter((c) => t.has(c));
  if (cores(pa).length && cores(pb).length && !cores(pa).some((c) => pb.has(c))) return null;
  // Sem código de modelo, o começo do nome também precisa ser o mesmo.
  if (!codigos.length) {
    const inicio = b.split(" ").filter((p) => p.length > 2 && !/\d/.test(p) && !ENFEITE.has(p)).slice(0, palavras.length);
    if (inicio.filter((p) => pa.has(p)).length / (inicio.length || 1) < 0.7) return null;
  }
  return batem;
}

// O catálogo tem cadastros repetidos e sem vendedor, que abrem como "produto
// indisponível". O ranking de mais vendidos separa: posição = à venda;
// "does not have position" = tem anúncio, fora do ranking; "not found" = não
// tem venda nenhuma (conferido na página de cada caso em 26/12/2026).
async function aVenda(apiGet, id) {
  try { return 1000 - Number((await apiGet(`/highlights/MLB/product/${id}`)).position || 999); }
  catch (erro) { return /does not have position/i.test(erro.message) ? 0 : null; }
}

export async function ofertasDoRadar(apiGet, jaPublicado = () => false, detalhar = false) {
  let fila = [];
  try { fila = JSON.parse(await readFile(FILA, "utf8")); } catch { return []; }
  const frescas = fila
    .filter((o) => detalhar || Date.now() - Date.parse(o.achadoEm) < IDADE_MAX_MS)
    .sort((a, b) => Date.parse(b.achadoEm) - Date.parse(a.achadoEm))
    .slice(0, detalhar ? 30 : BUSCAS_POR_RODADA);
  const achadas = [];
  const vistos = new Set();
  for (const oferta of frescas) {
    if (!detalhar && achadas.length >= LOCALIZADAS_POR_RODADA) break;
    let resultados;
    const consulta = String(oferta.titulo).replace(/R\$.*$/, "").replace(/[^\p{L}\p{N}.,+ -]/gu, " ").replace(/\s+/g, " ").trim().slice(0, 90);
    try {
      resultados = (await apiGet(`/products/search?status=active&site_id=MLB&limit=10&q=${encodeURIComponent(consulta)}`)).results || [];
    } catch (erro) {
      console.warn(`Radar ML, busca falhou: ${erro.message}`);
      break;
    }
    const iguais = resultados.map((p) => ({ p, nota: semelhanca(oferta.titulo, p.name) }))
      .filter((x) => x.nota !== null).sort((x, y) => y.nota - x.nota).slice(0, 5);
    for (const x of iguais) x.venda = await aVenda(apiGet, x.p.id);
    const melhor = iguais.filter((x) => x.venda !== null).sort((x, y) => y.venda - x.venda || y.nota - x.nota)[0];
    if (detalhar) {
      console.log(`\nPOST  ${oferta.titulo} | R$ ${oferta.preco}`);
      console.log(melhor ? `  OK  ${melhor.p.id} ${melhor.p.name} (${melhor.nota.toFixed(2)}, ${melhor.venda ? `${1000 - melhor.venda}o no ranking` : "fora do ranking"})` : `  --  ${iguais.length} iguais, nenhum à venda. Perto: ${resultados.slice(0, 4).map((p) => p.name).join(" || ") || "nenhum"}`);
    }
    if (!melhor || vistos.has(melhor.p.id) || jaPublicado(melhor.p.id)) continue;
    vistos.add(melhor.p.id);
    let foto = melhor.p.pictures?.[0]?.url;
    if (!foto) try { foto = (await apiGet(`/products/${melhor.p.id}`)).pictures?.[0]?.url; } catch { /* segue sem foto */ }
    achadas.push({
      id: melhor.p.id,
      catalog_product_id: melhor.p.id,
      title: melhor.p.name,
      price: Number(oferta.preco),
      original_price: Number(oferta.precoDe) || null,
      permalink: `https://www.mercadolivre.com.br/p/${melhor.p.id}`,
      thumbnail: String(foto || "").replace(/^http:/, "https:"),
      sold_quantity: 100 * (oferta.canais?.length || 1),
      cupomDoPost: oferta.cupom || null,
      sourceCategoryId: "radar",
    });
  }
  console.log(`Mercado Livre (radar dos grupos): ${fila.length} na fila, ${frescas.length} consultadas, ${achadas.length} localizadas.`);
  return achadas;
}