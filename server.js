/*
 * Servidor da LP de Carreiras (V4 Lima & Co).
 * Serve os arquivos estáticos e, na página da vaga, coloca o nome da vaga
 * no título e na prévia de link (LinkedIn, WhatsApp etc.), que não rodam JavaScript.
 * Sem dependências: só Node 18+.
 */
const http = require("http");
const fs = require("fs");
const path = require("path");

const PORT = Number(process.env.CARREIRAS_PORT || 80);
const ROOT = __dirname;
const SITE = "https://carreiras.v4lima.com";
const VAGAS_URL = "https://script.google.com/macros/s/AKfycbymKsfQFDxYosUHBI5aX0RWstfjTrz2SlTdJBrq9fddikA13XfTomnQidnT1F4c4wbapA/exec";
const CACHE_MS = 5 * 60 * 1000;

const TIPOS = {
  ".html": "text/html; charset=utf-8", ".css": "text/css; charset=utf-8", ".js": "text/javascript; charset=utf-8",
  ".json": "application/json; charset=utf-8", ".png": "image/png", ".jpg": "image/jpeg", ".jpeg": "image/jpeg",
  ".webp": "image/webp", ".svg": "image/svg+xml", ".ico": "image/x-icon", ".txt": "text/plain; charset=utf-8",
  ".xml": "application/xml; charset=utf-8", ".pdf": "application/pdf"
};

/* Mesmas regras da vaga.html para montar o id da vaga a partir do nome */
const norm = s => String(s || "").normalize("NFD").replace(/[̀-ͯ]/g, "").trim().toLowerCase();
const col = s => norm(s).replace(/[^a-z0-9]+$/, "").replace(/\s+/g, " ");
const slug = s => norm(s).replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
const esc = s => String(s || "").replace(/[&<>"]/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));

let cache = { em: 0, vagas: null };
async function vagas() {
  if (cache.vagas && Date.now() - cache.em < CACHE_MS) return cache.vagas;
  try {
    const ctl = new AbortController();
    const t = setTimeout(() => ctl.abort(), 4000);
    const r = await fetch(VAGAS_URL, { signal: ctl.signal, redirect: "follow" });
    clearTimeout(t);
    const j = await r.json();
    if (Array.isArray(j)) cache = { em: Date.now(), vagas: j };
  } catch (e) { /* usa o que já tinha */ }
  return cache.vagas || [];
}

function campo(linha, nome) {
  const k = Object.keys(linha).find(x => col(x) === nome);
  return k ? String(linha[k]).trim() : "";
}

function resumo(txt, extra) {
  let s = String(txt || "").replace(/\s+/g, " ").trim();
  if (extra) s = s ? `${extra}. ${s}` : extra;
  if (s.length > 200) s = s.slice(0, 197).replace(/\s+\S*$/, "") + "...";
  return s;
}

async function paginaVaga(html, id) {
  let titulo = "", desc = "";
  if (id === "banco-de-talentos") {
    titulo = "Banco de talentos";
    desc = "Não encontrou a vaga ideal agora? Deixe seu currículo com a V4 Lima & Co. Quando surgir uma oportunidade com o seu perfil, o time de People entra em contato.";
  } else if (id) {
    const v = (await vagas()).find(l => slug(campo(l, "vaga")) === id && norm(campo(l, "status")) !== "fechada");
    if (v) {
      titulo = campo(v, "vaga");
      const info = [campo(v, "modelo"), campo(v, "local")].filter(Boolean).join(" · ");
      desc = resumo(campo(v, "descricao"), info) || "Veja responsabilidades, requisitos, o que oferecemos e inscreva-se.";
    }
  }
  if (!titulo) return html;
  const tituloPagina = `${titulo} | V4 Lima & Co`;
  const url = `${SITE}/vaga.html?v=${encodeURIComponent(id)}`;
  return html
    .replace(/<title>[^<]*<\/title>/, `<title>${esc(tituloPagina)}</title>`)
    .replace(/<meta name="description" content="[^"]*">/, `<meta name="description" content="${esc(desc)}">`)
    .replace(/<meta property="og:title" content="[^"]*">/, `<meta property="og:title" content="${esc(`Vaga: ${titulo} | V4 Lima & Co`)}">\n<meta property="og:url" content="${esc(url)}">`)
    .replace(/<meta property="og:description" content="[^"]*">/, `<meta property="og:description" content="${esc(desc)}">`)
    .replace(/<h1 id="j-title">[^<]*<\/h1>/, `<h1 id="j-title">${esc(titulo)}</h1>`);
}

function arquivo(urlPath) {
  let p = decodeURIComponent(urlPath.split("?")[0]);
  if (p.endsWith("/")) p += "index.html";
  let f = path.normalize(path.join(ROOT, p));
  if (!f.startsWith(ROOT + path.sep)) return null;
  const base = path.basename(f);
  if (base === "server.js" || base === "package.json" || base.startsWith(".")) return null;
  if (!path.extname(f) && fs.existsSync(f + ".html")) f += ".html";
  return fs.existsSync(f) && fs.statSync(f).isFile() ? f : null;
}

http.createServer(async (req, res) => {
  try {
    const u = new URL(req.url, SITE);
    const f = arquivo(u.pathname);
    if (!f || (req.method !== "GET" && req.method !== "HEAD")) {
      res.writeHead(f ? 405 : 404, { "Content-Type": "text/html; charset=utf-8" });
      return res.end(f ? "" : '<!doctype html><meta charset="utf-8"><title>Página não encontrada</title><p>Página não encontrada. <a href="/">Ver vagas</a></p>');
    }
    const tipo = TIPOS[path.extname(f).toLowerCase()] || "application/octet-stream";
    const headers = { "Content-Type": tipo };
    if (path.basename(f) === "vaga.html") {
      let html = fs.readFileSync(f, "utf8");
      html = await paginaVaga(html, u.searchParams.get("v") || "");
      headers["Cache-Control"] = "no-cache";
      res.writeHead(200, headers);
      return res.end(req.method === "HEAD" ? "" : html);
    }
    if (tipo.startsWith("text/html")) headers["Cache-Control"] = "no-cache";
    res.writeHead(200, headers);
    if (req.method === "HEAD") return res.end();
    fs.createReadStream(f).pipe(res);
  } catch (e) {
    res.writeHead(500, { "Content-Type": "text/plain; charset=utf-8" });
    res.end("Erro");
  }
}).listen(PORT, () => console.log(`Carreiras no ar na porta ${PORT}`));
