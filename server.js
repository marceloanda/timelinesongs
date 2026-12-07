import express from "express";
import cors from "cors";
import crypto from "crypto";
import fs from "fs";
import path from "path";
import { fileURLToPath } from "url";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

// Carrega .env automaticamente se existir no diretório do projeto
const envPath = path.join(__dirname, ".env");
if (fs.existsSync(envPath)) {
  if (typeof process.loadEnvFile === "function") {
    process.loadEnvFile(envPath);
  } else {
    const linhas = fs.readFileSync(envPath, "utf-8").split(/\r?\n/);
    for (const linha of linhas) {
      const limpo = linha.trim();
      if (!limpo || limpo.startsWith("#")) continue;
      const idx = limpo.indexOf("=");
      if (idx === -1) continue;
      const chave = limpo.slice(0, idx).trim();
      let valor = limpo.slice(idx + 1).trim();
      if (
        (valor.startsWith('"') && valor.endsWith('"')) ||
        (valor.startsWith("'") && valor.endsWith("'"))
      ) {
        valor = valor.slice(1, -1);
      }
      if (!process.env[chave]) {
        process.env[chave] = valor;
      }
    }
  }
}

const app = express();
app.use(cors());
app.use(express.json());
app.use(express.static(__dirname));

const PORT = process.env.PORT || 3000;
const SUPABASE_URL = process.env.SUPABASE_URL;
const SUPABASE_SERVICE_ROLE_KEY = process.env.SUPABASE_SERVICE_ROLE_KEY;
const TABELA_SONGS = process.env.SUPABASE_SONGS_TABLE || "songs";
const TABELA_RANKING = process.env.SUPABASE_RANKING_TABLE || "ranking";

if (!SUPABASE_URL || !SUPABASE_SERVICE_ROLE_KEY) {
  console.error("Defina SUPABASE_URL e SUPABASE_SERVICE_ROLE_KEY no arquivo .env ou variáveis de ambiente.");
  process.exit(1);
}

const partidas = new Map();
const TTL_PARTIDA_MS = 1000 * 60 * 60; // 1 hora

function getSupabaseHeaders(extra = {}) {
  return {
    "apikey": SUPABASE_SERVICE_ROLE_KEY,
    "Authorization": `Bearer ${SUPABASE_SERVICE_ROLE_KEY}`,
    "Accept": "application/json",
    ...extra
  };
}

function getBaseUrl() {
  return SUPABASE_URL.replace(/\/+$/, "");
}

function embaralhar(lista) {
  const copia = [...lista];
  for (let i = copia.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [copia[i], copia[j]] = [copia[j], copia[i]];
  }
  return copia;
}

function limparPartidasExpiradas() {
  const agora = Date.now();
  for (const [id, partida] of partidas.entries()) {
    if (agora - partida.criadaEm > TTL_PARTIDA_MS) {
      partidas.delete(id);
    }
  }
}

async function buscarMusicasNoSupabase() {
  const endpoint = `${getBaseUrl()}/rest/v1/${encodeURIComponent(TABELA_SONGS)}?select=*`;
  const resp = await fetch(endpoint, {
    method: "GET",
    headers: getSupabaseHeaders()
  });

  if (!resp.ok) {
    throw new Error(`Falha ao buscar músicas no Supabase (${resp.status})`);
  }

  const dados = await resp.json();
  return (Array.isArray(dados) ? dados : [])
    .map((item, idx) => ({
      id: item.id ?? idx + 1,
      ano: Number(item.year),
      estilo: String(item.style || "").trim(),
      artista: String(item.artist || "").trim(),
      musica: String(item.songname || "").trim(),
      decada: String(item.decade || "").trim()
    }))
    .filter(c => c.estilo && c.artista && c.musica && Number.isFinite(c.ano));
}

function calcularPosicaoCorreta(timelineAnos, ano) {
  const idx = timelineAnos.findIndex(a => a > ano);
  return idx === -1 ? timelineAnos.length : idx;
}

// 1. Inicia partida no servidor e entrega o baralho SEM o ano ("ano")
app.post("/api/partida/iniciar", async (req, res) => {
  try {
    limparPartidasExpiradas();
    const cards = await buscarMusicasNoSupabase();
    if (cards.length < 2) {
      return res.status(400).json({ erro: "É necessário pelo menos 2 músicas válidas." });
    }

    const baralhoCompleto = embaralhar(cards);
    const matchId = crypto.randomUUID();

    const anosPorId = new Map();
    const cardsPorId = new Map();
    for (const c of baralhoCompleto) {
      anosPorId.set(String(c.id), c.ano);
      cardsPorId.set(String(c.id), c);
    }

    partidas.set(matchId, {
      matchId,
      criadaEm: Date.now(),
      vidas: 3,
      pontuacao: 0,
      timelineAnos: [],
      anosPorId,
      cardsPorId,
      encerrada: false,
      pontuacaoSalva: false
    });

    const baralhoPublico = baralhoCompleto.map(c => ({
      id: c.id,
      estilo: c.estilo,
      artista: c.artista,
      musica: c.musica,
      decada: c.decada
    }));

    return res.status(201).json({
      matchId,
      vidas: 3,
      pontuacao: 0,
      baralho: baralhoPublico
    });
  } catch (erro) {
    console.error(erro);
    return res.status(500).json({ erro: "Erro ao iniciar partida." });
  }
});

// 2. Valida cada jogada no servidor
app.post("/api/partida/jogada", (req, res) => {
  const { matchId, songId, slotIndex } = req.body || {};
  const partida = partidas.get(String(matchId || ""));

  if (!partida) {
    return res.status(404).json({ erro: "Partida não encontrada ou expirada." });
  }
  if (partida.encerrada) {
    return res.status(400).json({ erro: "A partida já foi encerrada." });
  }

  const idStr = String(songId ?? "");
  const indice = Number(slotIndex);
  const anoReal = partida.anosPorId.get(idStr);

  if (anoReal === undefined || !Number.isInteger(indice) || indice < 0 || indice > partida.timelineAnos.length) {
    return res.status(400).json({ erro: "Jogada inválida." });
  }

  partida.anosPorId.delete(idStr);

  const anterior = partida.timelineAnos[indice - 1];
  const proximo = partida.timelineAnos[indice];
  const correto = (!anterior || anterior <= anoReal) && (!proximo || anoReal <= proximo);

  if (correto) {
    partida.timelineAnos.splice(indice, 0, anoReal);
    partida.pontuacao += 1;
  } else {
    partida.vidas -= 1;
  }

  const semVidas = partida.vidas <= 0;
  const semCartas = partida.anosPorId.size === 0;
  if (semVidas || semCartas) {
    partida.encerrada = true;
  }

  const posCorreta = calcularPosicaoCorreta(partida.timelineAnos, anoReal);
  const detalhe = posCorreta === 0
    ? "Ela deveria ficar no início da timeline."
    : posCorreta === partida.timelineAnos.length
      ? "Ela deveria ficar no final da timeline."
      : `Ela deveria ficar entre ${partida.timelineAnos[posCorreta - 1]} e ${partida.timelineAnos[posCorreta]}.`;

  return res.json({
    correto,
    ano: anoReal,
    detalhe,
    pontuacao: partida.pontuacao,
    vidas: partida.vidas,
    encerrada: partida.encerrada
  });
});

async function lerErroSupabase(resp) {
  try {
    const json = await resp.json();
    return json.message || json.details || json.hint || JSON.stringify(json);
  } catch {
    return await resp.text().catch(() => "");
  }
}

// 3. Finaliza partida e grava a pontuação calculada no servidor
app.post("/api/partida/finalizar", async (req, res) => {
  try {
    const { matchId, userid } = req.body || {};
    const partida = partidas.get(String(matchId || ""));

    if (!partida) {
      return res.status(404).json({ erro: "Partida não encontrada." });
    }

    partida.encerrada = true;
    const nomeLimpo = String(userid || "").trim().slice(0, 30);

    if (!nomeLimpo) {
      return res.json({ salvo: false, motivo: "sem_usuario", pontuacao: partida.pontuacao });
    }

    if (partida.pontuacaoSalva) {
      return res.json({ salvo: false, motivo: "ja_salvo", pontuacao: partida.pontuacao });
    }

    const baseUrl = getBaseUrl();
    const tabela = encodeURIComponent(TABELA_RANKING);
    const filtro = `userid=eq.${encodeURIComponent(nomeLimpo)}`;

    const consultaResp = await fetch(`${baseUrl}/rest/v1/${tabela}?${filtro}&select=*&limit=1`, {
      method: "GET",
      headers: getSupabaseHeaders()
    });

    if (!consultaResp.ok) {
      const detalhe = await lerErroSupabase(consultaResp);
      throw new Error(`Erro ao consultar ranking (${consultaResp.status}): ${detalhe}`);
    }

    const existentes = await consultaResp.json();
    const points = partida.pontuacao;

    if (Array.isArray(existentes) && existentes.length > 0) {
      const registro = existentes[0];
      const melhorHistorica = Number(registro.points) || 0;
      if (points > melhorHistorica) {
        const patchResp = await fetch(`${baseUrl}/rest/v1/${tabela}?${filtro}`, {
          method: "PATCH",
          headers: getSupabaseHeaders({
            "Content-Type": "application/json",
            "Prefer": "return=representation"
          }),
          body: JSON.stringify({ points })
        });
        if (!patchResp.ok) {
          const detalhe = await lerErroSupabase(patchResp);
          throw new Error(`Erro ao atualizar ranking (${patchResp.status}): ${detalhe}`);
        }
        partida.pontuacaoSalva = true;
        return res.json({ salvo: true, novoRecorde: true, points, userid: nomeLimpo });
      }
      partida.pontuacaoSalva = true;
      return res.json({ salvo: false, novoRecorde: false, melhorHistorica, points, userid: nomeLimpo });
    } else {
      const postResp = await fetch(`${baseUrl}/rest/v1/${tabela}`, {
        method: "POST",
        headers: getSupabaseHeaders({
          "Content-Type": "application/json",
          "Prefer": "return=representation"
        }),
        body: JSON.stringify({ userid: nomeLimpo, points })
      });
      if (!postResp.ok) {
        const detalhe = await lerErroSupabase(postResp);
        throw new Error(`Erro ao inserir no ranking (${postResp.status}): ${detalhe}`);
      }
      partida.pontuacaoSalva = true;
      return res.status(201).json({ salvo: true, novoRecorde: true, points, userid: nomeLimpo });
    }
  } catch (erro) {
    console.error("Detalhe ao salvar no ranking:", erro);
    return res.status(500).json({ erro: erro.message || "Erro ao salvar pontuação no ranking." });
  }
});

app.listen(PORT, () => {
  console.log(`Servidor Node rodando em http://localhost:${PORT}`);
});
