/* « Nos jeux Steam en commun » : le formulaire (2 à 6 profils), la recherche auprès du bot et l'affichage.
   Les profils sont gardés dans l'adresse de la page (?p=…&p=…) : le lien se partage et relance la recherche.
   Rien n'est écrit dans le navigateur, sauf les derniers profils tapés (pour ne pas les retaper). */
(function () {
  "use strict";
  var API = "https://bot.lasquadbot.eu/api/communs";
  var MIN = 2, MAX = 6, PAGE = 24, SAVED = "lasquad-communs";

  var form = document.getElementById("form");
  var fields = document.getElementById("fields");
  var addBtn = document.getElementById("add");
  var go = document.getElementById("go");
  var error = document.getElementById("error");
  var results = document.getElementById("results");
  var games = [], shown = 0;

  function el(tag, cls, text) {
    var node = document.createElement(tag);
    if (cls) node.className = cls;
    if (text != null) node.textContent = text;
    return node;
  }

  // ------------------------------------------------------------ les champs
  function inputs() { return Array.prototype.slice.call(fields.querySelectorAll("input")); }

  function renumber() {
    var rows = fields.querySelectorAll(".cm-field");
    rows.forEach(function (row, i) {
      row.querySelector("label").textContent = i + 1;
      row.querySelector("input").id = "p" + i;
      row.querySelector("label").htmlFor = "p" + i;
      var x = row.querySelector(".cm-x");
      x.hidden = rows.length <= MIN;
    });
    addBtn.hidden = rows.length >= MAX;
  }

  function addField(value) {
    if (inputs().length >= MAX) return;
    var row = el("div", "cm-field");
    var label = el("label");
    var input = el("input");
    input.type = "text";
    input.autocomplete = "off";
    input.spellcheck = false;
    input.placeholder = inputs().length === 0 ? "Ton profil Steam" : "Le profil d'un ami";
    input.value = value || "";
    input.addEventListener("input", function () { clearFieldError(row); });
    var x = el("button", "cm-x", "×");
    x.type = "button";
    x.setAttribute("aria-label", "Retirer ce profil");
    x.addEventListener("click", function () {
      var next = row.nextElementSibling;
      if (next && next.classList.contains("cm-field-error")) next.remove();
      row.remove();
      renumber();
    });
    row.append(label, input, x);
    fields.append(row);
    renumber();
    return input;
  }

  function clearFieldError(row) {
    row.querySelector("input").classList.remove("bad");
    var next = row.nextElementSibling;
    if (next && next.classList.contains("cm-field-error")) next.remove();
  }

  function fieldError(index, message) {
    var row = fields.querySelectorAll(".cm-field")[index];
    if (!row) return showError(message);
    clearFieldError(row);
    row.querySelector("input").classList.add("bad");
    row.after(el("p", "cm-field-error", message));
  }

  function showError(message) {
    error.textContent = message;
    error.hidden = !message;
  }

  // ------------------------------------------------------------ la recherche
  function search(values) {
    showError("");
    inputs().forEach(function (input) { clearFieldError(input.parentNode); });
    go.disabled = true;
    go.textContent = "Lecture des bibliothèques…";
    var query = values.map(function (v) { return "p=" + encodeURIComponent(v); }).join("&");
    fetch(API + "?" + query)
      .then(function (r) { return r.json().catch(function () { return { errors: [{ index: null, message: "Le serveur ne répond pas, réessaie." }] }; }); })
      .then(function (data) {
        if (data.errors) {
          data.errors.forEach(function (e) { e.index == null ? showError(e.message) : fieldError(e.index, e.message); });
          return;
        }
        try { history.replaceState(null, "", "?" + query + "#resultats"); } catch (e) { /* adresse inchangée */ }
        try { localStorage.setItem(SAVED, JSON.stringify(values)); } catch (e) { /* navigateur sans stockage */ }
        show(data);
      })
      .catch(function () { showError("Impossible de joindre le serveur. Vérifie ta connexion et réessaie."); })
      .then(function () {
        go.disabled = false;
        go.textContent = "Voir nos jeux en commun";
      });
  }

  form.addEventListener("submit", function (event) {
    event.preventDefault();
    var values = inputs().map(function (i) { return i.value.trim(); }).filter(Boolean);
    if (values.length < MIN) {
      showError("Il faut au moins 2 profils Steam.");
      return;
    }
    search(values);
  });
  addBtn.addEventListener("click", function () { var input = addField(""); if (input) input.focus(); });

  // ------------------------------------------------------------ l'affichage
  function plural(n, one, many) { return n + " " + (n > 1 ? many : one); }

  function show(data) {
    var players = document.getElementById("players");
    players.replaceChildren();
    data.players.forEach(function (p) {
      var chip = el("div", "cm-player");
      if (p.avatar) {
        var img = el("img");
        img.src = p.avatar; img.alt = ""; img.width = 34; img.height = 34;
        chip.append(img);
      } else {
        chip.append(el("span", "cm-noavatar"));
      }
      var txt = el("div");
      txt.append(el("b", null, p.name), el("span", null, plural(p.games, "jeu", "jeux")));
      chip.append(txt);
      players.append(chip);
    });
    document.getElementById("count").textContent = data.total
      ? plural(data.total, "jeu multijoueur en commun", "jeux multijoueurs en commun")
      : "Aucun jeu multijoueur en commun… pour l'instant";
    var note = document.getElementById("note");
    var notes = [];
    if (data.pending) notes.push(plural(data.pending, "jeu est encore en analyse", "jeux sont encore en analyse") + " : relancez dans quelques minutes pour les voir.");
    if (data.total > data.games.length) notes.push("Les " + data.games.length + " plus joués sont affichés.");
    note.textContent = notes.join(" ");
    note.hidden = !notes.length;
    games = data.games;
    shown = 0;
    document.getElementById("games").replaceChildren();
    if (!games.length) {
      document.getElementById("games").append(el("p", "cm-empty", "Pas de jeu multijoueur que tout le monde possède. Les jeux gratuits comptent pourtant : essayez avec moins de profils, ou ajoutez vos jeux hors Steam dans le bot Discord."));
    }
    more();
    results.hidden = false;
    results.scrollIntoView({ behavior: "smooth", block: "start" });
  }

  function card(g) {
    var a = el("a", "cm-game");
    a.href = g.url; a.target = "_blank"; a.rel = "noopener";
    var img = el("img");
    img.src = g.image; img.alt = ""; img.loading = "lazy"; img.width = 460; img.height = 215;
    var body = el("div", "cm-game-body");
    body.append(el("span", "cm-game-name", g.name));
    var tags = el("div", "cm-tags");
    if (g.free) tags.append(el("span", "cm-tag free", "Gratuit"));
    tags.append(el("span", "cm-tag" + (g.coop ? " coop" : ""), g.coop ? "Coop" : "Multijoueur"));
    if (g.max) tags.append(el("span", "cm-tag", g.max > 1 ? "Jusqu'à " + g.max + " joueurs" : "Solo"));
    body.append(tags);
    if (g.hours) body.append(el("span", "cm-hours", plural(g.hours, "heure jouée", "heures jouées") + " à vous tous"));
    a.append(img, body);
    return a;
  }

  function more() {
    var list = document.getElementById("games");
    games.slice(shown, shown + PAGE).forEach(function (g) { list.append(card(g)); });
    shown = Math.min(games.length, shown + PAGE);
    document.getElementById("more").hidden = shown >= games.length;
  }
  document.getElementById("more").addEventListener("click", more);

  // Copier le lien : sans ce droit (certaines applis), le lien est sélectionné dans la barre d'adresse
  var share = document.getElementById("share");
  share.addEventListener("click", function () {
    var url = location.href.split("#")[0];
    function done(text) { share.textContent = text; setTimeout(function () { share.textContent = "Copier le lien de la recherche"; }, 2000); }
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(url).then(function () { done("Lien copié ✓"); }, function () { done("Copiez l'adresse de la page"); });
    } else {
      done("Copiez l'adresse de la page");
    }
  });

  // ------------------------------------------------------------ au chargement
  var params = new URLSearchParams(location.search).getAll("p").filter(Boolean).slice(0, MAX);
  var saved = [];
  if (!params.length) {
    try { saved = JSON.parse(localStorage.getItem(SAVED) || "[]").slice(0, MAX); } catch (e) { saved = []; }
  }
  var start = params.length ? params : saved;
  for (var i = 0; i < Math.max(MIN, start.length); i++) addField(start[i] || "");
  if (params.length >= MIN) search(params);
})();
