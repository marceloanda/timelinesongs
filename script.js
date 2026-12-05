const CONFIG = {
  vidasIniciais: 3,
  supabaseUrl: 'https://wbpivjtkejpvdydcwogo.supabase.co',
  supabaseTabela: "songs",
  supabaseAnonKey: "sb_publishable_0bshYcWdrFf1_DTJG09ldA_aLZNkVxP"
};

const elementos = {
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
  badgesContainer: document.getElementById("badgesContainer"),
  restartGameButton: document.getElementById("restartGameButton")
};

let todosCards = [];
let baralho = [];
let cardAtual = null;
let timeline = [];
let vidas = CONFIG.vidasIniciais;
let pontuacao = 0;
let aguardandoContinuar = false;
let jogoEncerrado = false;
let acertosHistorico = [];
let arrastandoPointer = false;
let slotAlvoAtual = null;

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
  const baseUrl = CONFIG.supabaseUrl.replace(/\/+$/, "");
  const endpoint = `${baseUrl}/rest/v1/${encodeURIComponent(CONFIG.supabaseTabela)}?select=*`;

  const resposta = await fetch(endpoint, {
    method: "GET",
    headers: {
      "apikey": CONFIG.supabaseAnonKey,
      "Authorization": `Bearer ${CONFIG.supabaseAnonKey}`,
      "Accept": "application/json"
    }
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

function iniciarJogo() {
  baralho = embaralhar(todosCards);
  timeline = [];
  cardAtual = null;
  vidas = CONFIG.vidasIniciais;
  pontuacao = 0;
  acertosHistorico = [];
  aguardandoContinuar = false;
  jogoEncerrado = false;
  limparEstadoArrastoPointer();
  elementos.modal.classList.add("hidden");
  elementos.gameOverModal.classList.add("hidden");
  elementos.currentCard.style.visibility = "visible";
  atualizarStatus();
  renderizarTimeline();
  sortearProximoCard();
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

// Suporte a toque/arrasto no mobile via Pointer Events
function limparEstadoArrastoPointer() {
  arrastandoPointer = false;
  slotAlvoAtual = null;
  elementos.currentCard.classList.remove("dragging");
  document.querySelectorAll(".drop-slot").forEach(slot => {
    slot.classList.remove("drag-over", "drag-target");
  });
}

function encontrarSlotSobPonto(clientX, clientY) {
  const elementoSobDedo = document.elementFromPoint(clientX, clientY);
  return elementoSobDedo ? elementoSobDedo.closest(".drop-slot") : null;
}

elementos.currentCard.addEventListener("pointerdown", evento => {
  if (evento.pointerType === "mouse" && evento.button !== 0) return;
  if (!cardAtual || jogoEncerrado || aguardandoContinuar) return;
  if (evento.pointerType === "mouse") return;

  arrastandoPointer = true;
  slotAlvoAtual = null;

  if (elementos.currentCard.setPointerCapture) {
    try {
      elementos.currentCard.setPointerCapture(evento.pointerId);
    } catch {}
  }

  elementos.currentCard.classList.add("dragging");
  document.querySelectorAll(".drop-slot").forEach(slot => slot.classList.add("drag-target"));
});

elementos.currentCard.addEventListener("pointermove", evento => {
  if (!arrastandoPointer || !cardAtual || jogoEncerrado || aguardandoContinuar) return;

  evento.preventDefault();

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
});

elementos.currentCard.addEventListener("pointerup", evento => {
  if (!arrastandoPointer) return;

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

elementos.currentCard.addEventListener("pointercancel", () => {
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
    acertosHistorico.push(cardAtual);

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
  elementos.feedbackKicker.textContent = "ERRO";
  elementos.feedbackTitle.textContent = "Não foi dessa vez!";
  elementos.feedbackMessage.textContent = mensagem;
  elementos.continueButton.textContent = "Continuar";
  elementos.modal.classList.remove("hidden");
}

// ---------------------------------------------------------------------------
// CÁLCULO DE CONQUISTAS (BADGES)
// ---------------------------------------------------------------------------
function calcularConquistas() {
  const conquistas = [];
  const estilosCount = {};
  const decadasCount = {};
  const anosCount = {};

  acertosHistorico.forEach(card => {
    const estilo = card.estilo || "Geral";
    estilosCount[estilo] = (estilosCount[estilo] || 0) + 1;

    const decada = Math.floor(card.ano / 10) * 10;
    const decadaNome = `Anos ${decada}`;
    decadasCount[decadaNome] = (decadasCount[decadaNome] || 0) + 1;

    anosCount[card.ano] = (anosCount[card.ano] || 0) + 1;
  });

  // Estilos (1 e 5 acertos)
  for (const [estilo, qtd] of Object.entries(estilosCount)) {
    if (qtd >= 1) {
      conquistas.push({
        titulo: `${estilo} Iniciante`,
        descricao: `Acertou 1 música de ${estilo}`,
        imagem: "",
        emoji: "🎸"
      });
    }
    if (qtd >= 5) {
      conquistas.push({
        titulo: `Mestre do ${estilo}`,
        descricao: `Acertou 5 músicas de ${estilo}`,
        imagem: "",
        emoji: "🏆"
      });
    }
  }

  // Décadas (ex: Anos 90, etc.)
  for (const [decadaNome, qtd] of Object.entries(decadasCount)) {
    if (qtd >= 1) {
      conquistas.push({
        titulo: `Viajante ${decadaNome}`,
        descricao: `Acertou música(s) dos ${decadaNome}`,
        imagem: "",
        emoji: "⏳"
      });
    }
  }

  // Anos exatos (ex: 2 ou mais músicas do mesmo ano)
  for (const [ano, qtd] of Object.entries(anosCount)) {
    if (qtd >= 2) {
      conquistas.push({
        titulo: `Fã de ${ano}`,
        descricao: `Acertou ${qtd} músicas lançadas em ${ano}`,
        imagem: "",
        emoji: "🎯"
      });
    }
  }

  return conquistas;
}

function renderizarBadges() {
  elementos.badgesContainer.innerHTML = "";
  const conquistas = calcularConquistas();

  if (conquistas.length === 0) {
    elementos.badgesContainer.innerHTML = '<p class="achievements-subtitle" style="grid-column: 1/-1; text-align: center;">Nenhuma conquista desbloqueada nesta partida.</p>';
    return;
  }

  conquistas.forEach(badge => {
    const item = document.createElement("div");
    item.className = "badge-item";

    const wrap = document.createElement("div");
    wrap.className = "badge-icon-wrap";

    if (badge.imagem && badge.imagem.trim() !== "") {
      const img = document.createElement("img");
      img.src = badge.imagem;
      img.alt = badge.titulo;
      wrap.appendChild(img);
    } else {
      const span = document.createElement("span");
      span.textContent = badge.emoji;
      wrap.appendChild(span);
    }

    const title = document.createElement("h4");
    title.className = "badge-title";
    title.textContent = badge.titulo;

    const desc = document.createElement("p");
    desc.className = "badge-desc";
    desc.textContent = badge.descricao;

    item.append(wrap, title, desc);
    elementos.badgesContainer.appendChild(item);
  });
}

function encerrarJogo(vitoria) {
  jogoEncerrado = true;
  aguardandoContinuar = true;
  limparEstadoArrastoPointer();
  elementos.modal.classList.add("hidden");
  elementos.currentCard.style.visibility = "hidden";

  elementos.gameOverTitle.textContent = vitoria ? "Parabéns! Você Venceu!" : "Game Over";
  elementos.gameOverScoreText.textContent = `Sua pontuação final foi ${pontuacao} ${pontuacao === 1 ? "ponto" : "pontos"}.`;

  renderizarBadges();
  elementos.gameOverModal.classList.remove("hidden");
}

elementos.continueButton.addEventListener("click", () => {
  elementos.modal.classList.add("hidden");
  aguardandoContinuar = false;
  sortearProximoCard();
});

elementos.restartGameButton.addEventListener("click", () => {
  iniciarJogo();
});

carregarCards().catch(erro => {
  console.error(erro);
  elementos.currentGenre.textContent = "ERRO";
  elementos.currentSong.textContent = "Erro ao carregar dados";
  elementos.currentArtist.textContent = erro.message;
  elementos.currentCard.draggable = false;
  elementos.timeline.innerHTML = '<div class="empty-state">Confira a conexão com o Supabase e tente novamente.</div>';
});
