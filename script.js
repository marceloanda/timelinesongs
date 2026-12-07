const CONFIG = {
  vidasIniciais: 3,
  apiBaseUrl: "http://localhost:3000/api",
  supabaseUrl: "https://wbpivjtkejpvdydcwogo.supabase.co",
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

let matchIdAtual = null;
let baralho = [];
let cardAtual = null;
let timeline = [];
let vidas = CONFIG.vidasIniciais;
let pontuacao = 0;
let aguardandoContinuar = false;
let processandoJogada = false;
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

function getBaseApiUrl() {
  return CONFIG.apiBaseUrl.replace(/\/+$/, "");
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

async function iniciarJogo() {
  try {
    limparEstadoArrastoPointer();
    fecharModal(elementos.modal);
    fecharModal(elementos.gameOverModal);

    matchIdAtual = null;
    baralho = [];
    timeline = [];
    cardAtual = null;
    vidas = CONFIG.vidasIniciais;
    pontuacao = 0;
    aguardandoContinuar = false;
    processandoJogada = false;
    jogoEncerrado = false;
    elementos.rankingSaveStatus.textContent = "";

    elementos.currentGenre.textContent = "CARREGANDO";
    elementos.currentSong.textContent = "Iniciando partida...";
    elementos.currentArtist.textContent = "Conectando ao servidor";
    elementos.currentCard.draggable = false;
    elementos.currentCard.style.visibility = "visible";

    atualizarStatus();
    renderizarTimeline();
    carregarRanking();

    const resposta = await fetch(`${getBaseApiUrl()}/partida/iniciar`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "Accept": "application/json"
      }
    });

    const dados = await resposta.json().catch(() => ({}));
    if (!resposta.ok) {
      throw new Error(dados.erro || `Erro ao iniciar partida (${resposta.status})`);
    }

    matchIdAtual = dados.matchId;
    vidas = Number(dados.vidas ?? CONFIG.vidasIniciais);
    pontuacao = Number(dados.pontuacao ?? 0);
    baralho = Array.isArray(dados.baralho) ? dados.baralho : [];

    if (baralho.length < 2) {
      throw new Error("O servidor retornou menos de duas músicas válidas.");
    }

    atualizarStatus();
    renderizarTimeline();
    sortearProximoCard();
  } catch (erro) {
    console.error(erro);
    elementos.currentGenre.textContent = "ERRO";
    elementos.currentSong.textContent = "Erro ao iniciar partida";
    elementos.currentArtist.textContent = erro.message;
    elementos.currentCard.draggable = false;
    elementos.timeline.innerHTML = '<div class="empty-state">Confira se o servidor Node.js está rodando e tente novamente.</div>';
  }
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
    if (!cardAtual || jogoEncerrado || aguardandoContinuar || processandoJogada) return;
    evento.preventDefault();
    slot.classList.add("drag-over");
  });
  slot.addEventListener("dragleave", () => slot.classList.remove("drag-over"));
  slot.addEventListener("drop", evento => {
    evento.preventDefault();
    slot.classList.remove("drag-over");
    if (!cardAtual || jogoEncerrado || aguardandoContinuar || processandoJogada) return;
    tentarInserir(Number(slot.dataset.index));
  });
  return slot;
}

elementos.currentCard.addEventListener("dragstart", evento => {
  if (!cardAtual || jogoEncerrado || aguardandoContinuar || processandoJogada) {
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
  if (!cardAtual || jogoEncerrado || aguardandoContinuar || processandoJogada) return;

  arrastandoPointer = true;
  pointerIdAtivo = evento.pointerId;
  slotAlvoAtual = null;

  elementos.currentCard.classList.add("dragging");
  document.querySelectorAll(".drop-slot").forEach(slot => slot.classList.add("drag-target"));
});

window.addEventListener("pointermove", evento => {
  if (!arrastandoPointer || !cardAtual || jogoEncerrado || aguardandoContinuar || processandoJogada) return;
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
    !aguardandoContinuar &&
    !processandoJogada
  ) {
    tentarInserir(indiceEscolhido);
  }
});

window.addEventListener("pointercancel", evento => {
  if (pointerIdAtivo !== null && evento.pointerId !== pointerIdAtivo) return;
  limparEstadoArrastoPointer();
});

async function tentarInserir(indice) {
  if (!cardAtual || !matchIdAtual || processandoJogada || jogoEncerrado || aguardandoContinuar) return;

  processandoJogada = true;
  const cardJogado = cardAtual;
  cardAtual = null;
  elementos.currentCard.draggable = false;
  elementos.currentCard.style.visibility = "hidden";

  try {
    const resposta = await fetch(`${getBaseApiUrl()}/partida/jogada`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "Accept": "application/json"
      },
      body: JSON.stringify({
        matchId: matchIdAtual,
        songId: cardJogado.id,
        slotIndex: indice
      })
    });

    const resultado = await resposta.json().catch(() => ({}));
    if (!resposta.ok) {
      throw new Error(resultado.erro || `Erro ao validar jogada (${resposta.status})`);
    }

    pontuacao = Number(resultado.pontuacao ?? pontuacao);
    vidas = Number(resultado.vidas ?? vidas);

    if (resultado.correto) {
      timeline.splice(indice, 0, {
        ...cardJogado,
        ano: Number(resultado.ano)
      });

      renderizarTimeline();
      atualizarStatus();
      processandoJogada = false;

      if (resultado.encerrada || baralho.length === 0) {
        encerrarJogo(true);
      } else {
        sortearProximoCard();
      }
    } else {
      atualizarStatus();
      processandoJogada = false;

      const anoReal = Number(resultado.ano);
      const detalhe = resultado.detalhe || "";
      const texto = `O ano correto de "${cardJogado.musica}" era ${anoReal}. ${detalhe}`;

      if (resultado.encerrada || vidas <= 0) {
        encerrarJogo(false);
      } else {
        mostrarFeedbackErro(texto);
      }
    }
  } catch (erro) {
    console.error("Erro na jogada:", erro);
    // Restaura o card atual se houver falha de rede
    cardAtual = cardJogado;
    elementos.currentCard.draggable = true;
    elementos.currentCard.style.visibility = "visible";
    processandoJogada = false;
    mostrarFeedbackErro(`Não foi possível validar a jogada: ${erro.message}`);
  }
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

async function finalizarPartidaNoServidor(userid) {
  const nomeLimpo = String(userid || "").trim();
  if (!nomeLimpo) {
    elementos.rankingSaveStatus.textContent = "";
    return;
  }

  if (!matchIdAtual) {
    elementos.rankingSaveStatus.textContent = "Sessão de partida inválida para salvar no ranking.";
    return;
  }

  elementos.rankingSaveStatus.textContent = "Validando e salvando pontuação...";

  try {
    const resposta = await fetch(`${getBaseApiUrl()}/partida/finalizar`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "Accept": "application/json"
      },
      body: JSON.stringify({
        matchId: matchIdAtual,
        userid: nomeLimpo
      })
    });

    const dados = await resposta.json().catch(() => ({}));
    if (!resposta.ok) {
      throw new Error(dados.erro || `Falha ao salvar (${resposta.status})`);
    }

    if (dados.salvo && dados.novoRecorde) {
      elementos.rankingSaveStatus.textContent = `Novo recorde de ${dados.userid} salvo (${dados.points} pts)!`;
    } else if (dados.novoRecorde === false) {
      elementos.rankingSaveStatus.textContent = `Recorde anterior mantido (${dados.melhorHistorica} pts).`;
    } else {
      elementos.rankingSaveStatus.textContent = "";
    }

    await carregarRanking();
  } catch (erro) {
    console.error("Erro ao finalizar partida:", erro);
    elementos.rankingSaveStatus.textContent = `Não foi possível salvar no ranking (${erro.message}).`;
  }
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
  finalizarPartidaNoServidor(nomeUsuarioAtual);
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

iniciarJogo();
