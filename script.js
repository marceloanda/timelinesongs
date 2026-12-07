const CONFIG = {
  vidasIniciais: 3,
  supabaseUrl: 'https://wbpivjtkejpvdydcwogo.supabase.co',
  supabaseTabela: "songs",
  supabaseRankingTabela: "ranking",
  supabaseAnonKey: "sb_publishable_0bshYcWdrFf1_DTJG09ldA_aLZNkVxP"
};

const elementos = {
  usernameInput: document.getElementById("usernameInput"),
  rankingList: document.getElementById("rankingList"),
  currentCard: document.getElementById("currentCard"),
  currentGenre: document.getElementById("currentGenre"),
  currentSong: document.getElementById("currentSong"),
  currentArtist: document.getElementById("currentArtist"),
  timeline: document.getElementById("timeline"),
  score: document.getElementById("score"),
  lives: document.getElementById("lives"),
  modal: document.getElementById("feedbackModal"),
  feedbackIcon: document.getElementById("feedbackIcon"),
  feedbackKicker: document.getElementById("feedbackKicker"),
  feedbackTitle: document.getElementById("feedbackTitle"),
  feedbackMessage: document.getElementById("feedbackMessage"),
  continueButton: document.getElementById("continueButton"),
  gameOverModal: document.getElementById("gameOverModal"),
  gameOverTitle: document.getElementById("gameOverTitle"),
  gameOverScoreText: document.getElementById("gameOverScoreText"),
  rankingSaveStatus: document.getElementById("rankingSaveStatus"),
  restartGameButton: document.getElementById("restartGameButton"),
  closeGameOverButton: document.getElementById("closeGameOverButton")
};

let todosCards = [];
let baralho = [];
let cardAtual = null;
let timeline = [];
let vidas = CONFIG.vidasIniciais;
let pontuacao = 0;
let aguardandoContinuar = false;
let jogoEncerrado = false;
let arrastandoPointer = false;
let pointerIdAtivo = null;
let slotAlvoAtual = null;

function getSupabaseHeaders(extraHeaders = {}) {
  return {
    "apikey": CONFIG.supabaseAnonKey,
    "Authorization": `Bearer ${CONFIG.supabaseAnonKey}`,
    "Accept": "application/json",
    ...extraHeaders
  };
}

function getBaseSupabaseUrl() {
  return CONFIG.supabaseUrl.replace(/\/+$/, "");
}

function abrirModal(modalEl) {
  if (!modalEl) return;
  modalEl.classList.remove("hidden");
  modalEl.style.display = "grid";
}

function fecharModal(modalEl) {
  if (!modalEl) return;
  modalEl.classList.add("hidden");
  modalEl.style.display = "none";
}

function embaralhar(lista) {
  const copia = [...lista];
  for (let i = copia.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [copia[i], copia[j]] = [copia[j], copia[i]];
  }
  return copia;
}

function DadosAPI(dados) {
  const lista = Array.isArray(dados)
    ? dados
    : (dados?.data || dados?.musicas || dados?.items || []);

  if (!Array.isArray(lista)) {
    throw new Error("A resposta da API do Supabase não contém uma lista válida de músicas.");
  }

  return lista.map((item, indice) => {
    const artista = item.artist;
    const musica = item.songname;
    const ano = Number(item.year);
    const estilo = item.style;
    const decada = item.decade;

    return {
      id: item.id ?? indice + 1,
      ano: ano,
      estilo: String(estilo || "").trim(),
      artista: String(artista || "").trim(),
      musica: String(musica || "").trim(),
      decada: String(decada || "").trim() || (Number.isFinite(ano) ? `Anos ${Math.floor(ano / 10) * 10}` : "")
    };
  }).filter(card => card.estilo && card.artista && card.musica && Number.isFinite(card.ano));
}

async function carregarCards() {
  const endpoint = `${getBaseSupabaseUrl()}/rest/v1/${encodeURIComponent(CONFIG.supabaseTabela)}?select=*`;

  const resposta = await fetch(endpoint, {
    method: "GET",
    headers: getSupabaseHeaders()
  });

  if (!resposta.ok) {
    let detalheErro = "";
    try {
      const erroJson = await resposta.json();
      detalheErro = erroJson.message || erroJson.error_description || JSON.stringify(erroJson);
    } catch {
      detalheErro = await resposta.text();
    }
    throw new Error(`Erro no Supabase (${resposta.status}): ${detalheErro || "não foi possível carregar as músicas."}`);
  }

  const dadosJSON = await resposta.json();
  todosCards = DadosAPI(dadosJSON);

  if (todosCards.length < 2) {
    throw new Error("A tabela no Supabase precisa retornar pelo menos duas músicas válidas.");
  }

  iniciarJogo();
}

async function carregarRanking() {
  if (!elementos.rankingList) return;
  try {
    const endpoint = `${getBaseSupabaseUrl()}/rest/v1/${encodeURIComponent(CONFIG.supabaseRankingTabela)}?select=userid,points&order=points.desc&limit=5`;
    const resposta = await fetch(endpoint, {
      method: "GET",
      headers: getSupabaseHeaders()
    });

    if (!resposta.ok) {
      let detalhe = "";
      try {
        const errJson = await resposta.json();
        detalhe = errJson.message || "";
      } catch {}
      throw new Error(`Status ${resposta.status}${detalhe ? `: ${detalhe}` : ""}`);
    }

    const dados = await resposta.json();
    renderizarRanking(Array.isArray(dados) ? dados : []);
  } catch (erro) {
    console.error("Erro ao carregar ranking:", erro);
    elementos.rankingList.innerHTML = `<li class="ranking-empty">Ranking indisponível (${erro.message}).</li>`;
  }
}

function renderizarRanking(lista) {
  elementos.rankingList.innerHTML = "";

  if (!lista.length) {
    elementos.rankingList.innerHTML = '<li class="ranking-empty">Nenhuma pontuação registrada ainda.</li>';
    return;
  }

  lista.slice(0, 5).forEach((item, index) => {
    const li = document.createElement("li");
    li.className = `ranking-item${index === 0 ? " top-1" : ""}`;

    const pos = document.createElement("span");
    pos.className = "ranking-pos";
    pos.textContent = `#${index + 1}`;

    const user = document.createElement("span");
    user.className = "ranking-user";
    user.textContent = String(item.userid || "");
    user.title = String(item.userid || "");

    const pts = document.createElement("span");
    pts.className = "ranking-pts";
    pts.textContent = `${Number(item.points) || 0} pts`;

    li.append(pos, user, pts);
    elementos.rankingList.appendChild(li);
  });
}

async function salvarPontuacaoSeNecessario(userid, points) {
  const nomeLimpo = String(userid || "").trim();
  if (!nomeLimpo) {
    elementos.rankingSaveStatus.textContent = "";
    return;
  }

  elementos.rankingSaveStatus.textContent = "Salvando pontuação...";

  try {
    const baseUrl = getBaseSupabaseUrl();
    const tabela = encodeURIComponent(CONFIG.supabaseRankingTabela);
    const filtroUser = `userid=eq.${encodeURIComponent(nomeLimpo)}`;

    const consultaResp = await fetch(`${baseUrl}/rest/v1/${tabela}?${filtroUser}&select=userid,points&limit=1`, {
      method: "GET",
      headers: getSupabaseHeaders()
    });

    if (!consultaResp.ok) {
      throw new Error(`Falha ao consultar usuário (${consultaResp.status})`);
    }

    const registrosExistentes = await consultaResp.json();

    if (Array.isArray(registrosExistentes) && registrosExistentes.length > 0) {
      const melhorHistorica = Number(registrosExistentes[0].points) || 0;
      if (points > melhorHistorica) {
        const patchResp = await fetch(`${baseUrl}/rest/v1/${tabela}?${filtroUser}`, {
          method: "PATCH",
          headers: getSupabaseHeaders({
            "Content-Type": "application/json",
            "Prefer": "return=representation"
          }),
          body: JSON.stringify({ points })
        });

        if (!patchResp.ok) {
          throw new Error(`Falha ao atualizar recorde (${patchResp.status})`);
        }
        elementos.rankingSaveStatus.textContent = `Novo recorde de ${nomeLimpo} salvo (${points} pts)!`;
      } else {
        elementos.rankingSaveStatus.textContent = `Recorde anterior mantido (${melhorHistorica} pts).`;
      }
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
        throw new Error(`Falha ao inserir pontuação (${postResp.status})`);
      }
      elementos.rankingSaveStatus.textContent = `Pontuação de ${nomeLimpo} salva no ranking!`;
    }

    await carregarRanking();
  } catch (erro) {
    console.error("Erro ao salvar pontuação:", erro);
    elementos.rankingSaveStatus.textContent = `Não foi possível salvar no ranking (${erro.message}).`;
  }
}

function iniciarJogo() {
  baralho = embaralhar(todosCards);
  timeline = [];
  cardAtual = null;
  vidas = CONFIG.vidasIniciais;
  pontuacao = 0;
  aguardandoContinuar = false;
  jogoEncerrado = false;
  elementos.rankingSaveStatus.textContent = "";
  limparEstadoArrastoPointer();
  fecharModal(elementos.modal);
  fecharModal(elementos.gameOverModal);
  elementos.currentCard.style.visibility = "visible";
  atualizarStatus();
  renderizarTimeline();
  sortearProximoCard();
  carregarRanking();
}

function atualizarStatus() {
  elementos.score.textContent = pontuacao;
  elementos.lives.textContent = Array.from({ length: CONFIG.vidasIniciais }, (_, i) => i < vidas ? "♥" : "♡").join(" ");
  elementos.lives.setAttribute("aria-label", `${vidas} vidas restantes`);
}

function sortearProximoCard() {
  if (vidas <= 0) return encerrarJogo(false);
  if (baralho.length === 0) return encerrarJogo(true);
  cardAtual = baralho.pop();
  elementos.currentGenre.textContent = cardAtual.estilo;
  elementos.currentSong.textContent = cardAtual.musica;
  elementos.currentArtist.textContent = cardAtual.artista;
  elementos.currentCard.draggable = true;
  elementos.currentCard.classList.remove("dragging");
  elementos.currentCard.style.pointerEvents = "";
  elementos.currentCard.style.visibility = "visible";
  atualizarStatus();
  renderizarTimeline();
}

function renderizarTimeline() {
  elementos.timeline.innerHTML = "";
  if (timeline.length === 0) {
    elementos.timeline.appendChild(criarSlot(0));
    return;
  }
  timeline.forEach((card, indice) => {
    elementos.timeline.appendChild(criarSlot(indice));
    const item = document.createElement("article");
    item.className = "timeline-card";
    const ano = document.createElement("strong");
    ano.className = "year";
    ano.textContent = card.ano;

    const copy = document.createElement("div");
    copy.className = "card-copy";

    const estilo = document.createElement("span");
    estilo.className = "theme-tag";
    estilo.textContent = card.estilo;

    const musica = document.createElement("h4");
    musica.className = "song-name-timeline";
    musica.textContent = card.musica;

    const artista = document.createElement("p");
    artista.className = "artist-timeline";
    artista.textContent = card.artista;

    copy.append(estilo, musica, artista);
    item.append(ano, copy);
    elementos.timeline.appendChild(item);
  });
  elementos.timeline.appendChild(criarSlot(timeline.length));
}

function criarSlot(indice) {
  const slot = document.createElement("div");
  slot.className = "drop-slot";
  slot.dataset.index = indice;
  slot.setAttribute("aria-label", `Inserir na posição ${indice + 1}`);
  slot.addEventListener("dragover", evento => {
    if (!cardAtual || jogoEncerrado || aguardandoContinuar) return;
    evento.preventDefault();
    slot.classList.add("drag-over");
  });
  slot.addEventListener("dragleave", () => slot.classList.remove("drag-over"));
  slot.addEventListener("drop", evento => {
    evento.preventDefault();
    slot.classList.remove("drag-over");
    if (!cardAtual || jogoEncerrado || aguardandoContinuar) return;
    tentarInserir(Number(slot.dataset.index));
  });
  return slot;
}

elementos.currentCard.addEventListener("dragstart", evento => {
  if (!cardAtual || jogoEncerrado || aguardandoContinuar) {
    evento.preventDefault();
    return;
  }
  evento.dataTransfer.effectAllowed = "move";
  evento.dataTransfer.setData("text/plain", "card-atual");
  elementos.currentCard.classList.add("dragging");
  document.querySelectorAll(".drop-slot").forEach(slot => slot.classList.add("drag-target"));
});

elementos.currentCard.addEventListener("dragend", () => {
  elementos.currentCard.classList.remove("dragging");
  document.querySelectorAll(".drop-slot").forEach(slot => slot.classList.remove("drag-over", "drag-target"));
});

function limparEstadoArrastoPointer() {
  arrastandoPointer = false;
  pointerIdAtivo = null;
  slotAlvoAtual = null;
  elementos.currentCard.classList.remove("dragging");
  elementos.currentCard.style.pointerEvents = "";
  document.querySelectorAll(".drop-slot").forEach(slot => {
    slot.classList.remove("drag-over", "drag-target");
  });
}

function encontrarSlotSobPonto(clientX, clientY) {
  const slots = document.querySelectorAll(".drop-slot");
  for (const slot of slots) {
    const rect = slot.getBoundingClientRect();
    // Margem vertical generosa para facilitar o toque no mobile
    if (
      clientX >= rect.left - 16 &&
      clientX <= rect.right + 16 &&
      clientY >= rect.top - 10 &&
      clientY <= rect.bottom + 10
    ) {
      return slot;
    }
  }

  if (typeof document.elementsFromPoint === "function") {
    const pilha = document.elementsFromPoint(clientX, clientY);
    for (const el of pilha) {
      if (el && el.classList && el.classList.contains("drop-slot")) {
        return el;
      }
      const proximoSlot = el && el.closest ? el.closest(".drop-slot") : null;
      if (proximoSlot) return proximoSlot;
    }
  }

  const elementoSobDedo = document.elementFromPoint(clientX, clientY);
  return elementoSobDedo ? elementoSobDedo.closest(".drop-slot") : null;
}

elementos.currentCard.addEventListener("pointerdown", evento => {
  if (evento.pointerType === "mouse") return;
  if (!cardAtual || jogoEncerrado || aguardandoContinuar) return;

  arrastandoPointer = true;
  pointerIdAtivo = evento.pointerId;
  slotAlvoAtual = null;

  elementos.currentCard.classList.add("dragging");
  document.querySelectorAll(".drop-slot").forEach(slot => slot.classList.add("drag-target"));
});

window.addEventListener("pointermove", evento => {
  if (!arrastandoPointer || !cardAtual || jogoEncerrado || aguardandoContinuar) return;
  if (pointerIdAtivo !== null && evento.pointerId !== pointerIdAtivo) return;

  if (evento.cancelable) {
    evento.preventDefault();
  }

  const slotSobre = encontrarSlotSobPonto(evento.clientX, evento.clientY);

  if (slotSobre !== slotAlvoAtual) {
    if (slotAlvoAtual) {
      slotAlvoAtual.classList.remove("drag-over");
    }
    slotAlvoAtual = slotSobre;
    if (slotAlvoAtual) {
      slotAlvoAtual.classList.add("drag-over");
    }
  }
}, { passive: false });

window.addEventListener("pointerup", evento => {
  if (!arrastandoPointer) return;
  if (pointerIdAtivo !== null && evento.pointerId !== pointerIdAtivo) return;

  const slotFinal = encontrarSlotSobPonto(evento.clientX, evento.clientY) || slotAlvoAtual;
  const indiceEscolhido = slotFinal ? Number(slotFinal.dataset.index) : null;

  limparEstadoArrastoPointer();

  if (
    indiceEscolhido !== null &&
    Number.isInteger(indiceEscolhido) &&
    cardAtual &&
    !jogoEncerrado &&
    !aguardandoContinuar
  ) {
    tentarInserir(indiceEscolhido);
  }
});

window.addEventListener("pointercancel", evento => {
  if (pointerIdAtivo !== null && evento.pointerId !== pointerIdAtivo) return;
  limparEstadoArrastoPointer();
});

function tentarInserir(indice) {
  const anoNovo = cardAtual.ano;
  const anterior = timeline[indice - 1];
  const proximo = timeline[indice];
  const correto = (!anterior || anterior.ano <= anoNovo) && (!proximo || anoNovo <= proximo.ano);

  if (correto) {
    timeline.splice(indice, 0, cardAtual);
    pontuacao++;

    cardAtual = null;
    elementos.currentCard.style.visibility = "hidden";
    renderizarTimeline();
    atualizarStatus();

    if (baralho.length === 0) {
      encerrarJogo(true);
    } else {
      sortearProximoCard();
    }
  } else {
    vidas--;
    const posicaoCorreta = encontrarPosicaoCorreta(anoNovo);
    const detalhe = posicaoCorreta === 0
      ? "Ela deveria ficar no início da timeline."
      : posicaoCorreta === timeline.length
        ? "Ela deveria ficar no final da timeline."
        : `Ela deveria ficar entre ${timeline[posicaoCorreta - 1].ano} e ${timeline[posicaoCorreta].ano}.`;
    const texto = `O ano correto de "${cardAtual.musica}" era ${anoNovo}. ${detalhe}`;
    cardAtual = null;
    elementos.currentCard.style.visibility = "hidden";
    atualizarStatus();

    if (vidas <= 0) {
      encerrarJogo(false);
    } else {
      mostrarFeedbackErro(texto);
    }
  }
}

function encontrarPosicaoCorreta(ano) {
  return timeline.findIndex(card => card.ano > ano) === -1
    ? timeline.length
    : timeline.findIndex(card => card.ano > ano);
}

function mostrarFeedbackErro(mensagem) {
  aguardandoContinuar = true;
  elementos.feedbackIcon.textContent = "!";
  elementos.feedbackIcon.classList.add("error");
  elementos.feedbackKicker.textContent = "";
  elementos.feedbackTitle.textContent = "Errou!";
  elementos.feedbackMessage.textContent = mensagem;
  elementos.continueButton.textContent = "Continuar";
  abrirModal(elementos.modal);
}

function encerrarJogo(vitoria) {
  if (jogoEncerrado) return;
  jogoEncerrado = true;
  aguardandoContinuar = true;
  limparEstadoArrastoPointer();
  fecharModal(elementos.modal);
  elementos.currentCard.style.visibility = "hidden";

  if (elementos.usernameInput && typeof elementos.usernameInput.blur === "function") {
    elementos.usernameInput.blur();
  }

  const nomeUsuarioAtual = elementos.usernameInput ? elementos.usernameInput.value : "";

  elementos.gameOverTitle.textContent = vitoria ? "Parabéns! Você Venceu!" : "Game Over";
  elementos.gameOverScoreText.textContent = `Sua pontuação final foi ${pontuacao} ${pontuacao === 1 ? "ponto" : "pontos"}.`;

  abrirModal(elementos.gameOverModal);
  salvarPontuacaoSeNecessario(nomeUsuarioAtual, pontuacao);
}

elementos.continueButton.addEventListener("click", () => {
  fecharModal(elementos.modal);
  aguardandoContinuar = false;
  sortearProximoCard();
});

elementos.restartGameButton.addEventListener("click", () => {
  iniciarJogo();
});

elementos.closeGameOverButton.addEventListener("click", () => {
  fecharModal(elementos.gameOverModal);
});

carregarCards().catch(erro => {
  console.error(erro);
  elementos.currentGenre.textContent = "ERRO";
  elementos.currentSong.textContent = "Erro ao carregar dados";
  elementos.currentArtist.textContent = erro.message;
  elementos.currentCard.draggable = false;
  elementos.timeline.innerHTML = '<div class="empty-state">Confira a conexão com o Supabase e tente novamente.</div>';
});
