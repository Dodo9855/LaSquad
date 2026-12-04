/* « Nos jeux Steam en commun » :
   1. « Se connecter avec Steam » (page officielle, gérée par le bot) : retour ici avec un jeton (#s=…), gardé
      dans le navigateur pour ne pas se reconnecter à chaque fois ;
   2. ses amis Steam (en ligne d'abord), une recherche, jusqu'à 5 amis cochés, ou un lien de profil collé ;
   3. ou, sans se connecter, 2 à 6 profils collés à la main.
   Les profils comparés sont gardés dans l'adresse (?p=…&p=…) : le lien se partage et relance la recherche. */
(function () {
  "use strict";
  var BOT = "https://bot.lasquadbot.eu";
  var MIN = 2, MAX = 6, PAGE = 24;
  var SESSION = "lasquad-steam", SAVED = "lasquad-communs";
  var LOOKS_LIKE_PROFILE = /steamcommunity\.com\/(id|profiles)\/|^7656119\d{10}$/i;

  function $(id) { return document.getElementById(id); }
  function el(tag, cls, text) {
    var node = document.createElement(tag);
    if (cls) node.className = cls;
    if (text != null) node.textContent = text;
    return node;
  }
  function store(key, value) {
    try { value == null ? localStorage.removeItem(key) : localStorage.setItem(key, value); } catch (e) { /* sans stockage */ }
  }
  function read(key) { try { return localStorage.getItem(key); } catch (e) { return null; } }
  function plural(n, one, many) { return n + " " + (n > 1 ? many : one); }
  function avatar(url, size) {
    if (!url) return el("span", "cm-noavatar");
    var img = el("img");
    img.src = url; img.alt = ""; img.width = size; img.height = size; img.referrerPolicy = "no-referrer";
    return img;
  }
  function message(node, text) { node.textContent = text || ""; node.hidden = !text; }

  var steps = { login: $("login"), picker: $("picker"), form: $("form") };
  function step(name) {
    Object.keys(steps).forEach(function (k) { steps[k].hidden = k !== name; });
  }

  // ------------------------------------------------------------ la recherche (commune aux deux façons)
  // `who` : le nom affiché de chaque profil (pour dire lequel ne marche pas) ; `onError(index, texte)`
  function compare(values, who, button, idle, onError, onGlobal) {
    button.disabled = true;
    button.textContent = "Lecture des bibliothèques…";
    var query = values.map(function (v) { return "p=" + encodeURIComponent(v); }).join("&");
    return fetch(BOT + "/api/communs?" + query)
      .then(function (r) { return r.json().catch(function () { return { errors: [{ index: null, message: "Le serveur ne répond pas, réessaie." }] }; }); })
      .then(function (data) {
        if (data.errors) {
          data.errors.forEach(function (e) {
            if (e.index == null) onGlobal(e.message);
            else onError(e.index, e.message, who[e.index]);
          });
          return;
        }
        try { history.replaceState(null, "", "?" + query); } catch (e) { /* adresse inchangée */ }
        show(data);
      })
      .catch(function () { onGlobal("Impossible de joindre le serveur. Vérifie ta connexion et réessaie."); })
      .then(function () {
        button.textContent = idle();
        button.disabled = false;
        if (typeof refreshCompare === "function") refreshCompare();
      });
  }

  // ------------------------------------------------------------ 2. les amis Steam
  var session = null, me = null, friends = [], picked = [];  // picked : [{id | text, name, avatar}]
  var search = $("search"), list = $("friends"), compareBtn = $("compare"), pickerError = $("picker-error");

  function loadFriends() {
    step("picker");
    list.replaceChildren(el("p", "cm-friends-empty", "Chargement de tes amis Steam…"));
    fetch(BOT + "/api/amis?s=" + encodeURIComponent(session))
      .then(function (r) { return r.json(); })
      .then(function (data) {
        if (data.login) { logout(data.errors && data.errors[0].message); return; }
        if (data.errors) { message(pickerError, data.errors[0].message); list.replaceChildren(); return; }
        me = data.me;
        friends = data.friends || [];
        var chip = $("me");
        chip.replaceChildren(avatar(me.avatar, 34));
        var txt = el("div");
        txt.append(el("b", null, me.name), el("span", null, "Connecté avec Steam"));
        chip.append(txt);
        message($("friends-note"), data.friends_error || (friends.length ? "" : "Aucun ami sur ce compte Steam : colle le lien d'un profil dans la recherche."));
        renderFriends();
      })
      .catch(function () {
        list.replaceChildren();
        message(pickerError, "Impossible de joindre le serveur. Vérifie ta connexion et réessaie.");
      });
  }

  function isPicked(id) { return picked.some(function (p) { return p.id === id; }); }

  function friendRow(f) {
    var b = el("button", "cm-friend");
    b.type = "button";
    b.setAttribute("role", "listitem");
    var on = isPicked(f.id);
    b.setAttribute("aria-pressed", on ? "true" : "false");
    b.disabled = !f.public || (!on && picked.length >= MAX - 1);
    var txt = el("span", "cm-friend-txt");
    txt.append(el("b", null, f.name));
    var status = el("span", f.online && f.public ? "on" : null, !f.public ? "Profil privé" : f.online ? "En ligne" : "Hors ligne");
    txt.append(status);
    b.append(avatar(f.avatar, 34), txt, el("span", "cm-check", "✓"));
    b.addEventListener("click", function () {
      if (isPicked(f.id)) picked = picked.filter(function (p) { return p.id !== f.id; });
      else picked.push({ id: f.id, name: f.name, avatar: f.avatar });
      message(pickerError, "");
      renderFriends();
    });
    return b;
  }

  function renderFriends() {
    var q = search.value.trim().toLowerCase();
    var rows = [];
    // Les profils collés (pas des amis) restent en haut, cochés
    picked.filter(function (p) { return p.text; }).forEach(function (p) {
      rows.push(friendRow({ id: p.id, name: p.name, avatar: null, public: true, online: false }));
    });
    var shown = friends.filter(function (f) { return !q || f.name.toLowerCase().indexOf(q) !== -1; });
    // Les amis cochés d'abord, puis les autres
    shown.sort(function (a, b) { return isPicked(b.id) - isPicked(a.id); });
    shown.slice(0, 200).forEach(function (f) { rows.push(friendRow(f)); });
    if (q && LOOKS_LIKE_PROFILE.test(search.value.trim()) && picked.length < MAX - 1) {
      var add = el("button", "cm-friend");
      add.type = "button";
      var txt = el("span", "cm-friend-txt");
      txt.append(el("b", null, "Ajouter ce profil"), el("span", null, search.value.trim()));
      add.append(el("span", "cm-noavatar"), txt, el("span", "cm-check", "+"));
      add.addEventListener("click", function () {
        var text = search.value.trim();
        picked.push({ id: "colle:" + text, text: text, name: text });
        search.value = "";
        renderFriends();
      });
      rows.unshift(add);
    } else if (!shown.length && friends.length) {
      rows.push(el("p", "cm-friends-empty", "Aucun ami ne s'appelle comme ça. Tu peux aussi coller le lien de son profil."));
    }
    list.replaceChildren.apply(list, rows);
    refreshCompare();
  }

  function compareLabel() {
    return picked.length ? "Comparer avec " + plural(picked.length, "ami", "amis") : "Choisis jusqu'à 5 amis";
  }
  function refreshCompare() {
    compareBtn.disabled = !picked.length;
    compareBtn.textContent = compareLabel();
  }

  search.addEventListener("input", renderFriends);
  compareBtn.addEventListener("click", function () {
    if (!me || !picked.length) return;
    message(pickerError, "");
    var values = [me.id].concat(picked.map(function (p) { return p.text || p.id; }));
    var who = ["Toi"].concat(picked.map(function (p) { return p.name; }));
    compare(values, who, compareBtn, compareLabel,
      function (index, text, name) { message(pickerError, (index === 0 ? "Ton profil" : name) + " : " + text); },
      function (text) { message(pickerError, text); });
  });

  function logout(reason) {
    session = null; me = null; friends = []; picked = [];
    store(SESSION, null);
    step("login");
    if (reason) message($("login-error"), reason);
  }
  $("logout").addEventListener("click", function () { logout(); });

  // ------------------------------------------------------------ 3. à la main
  var fields = $("fields"), addBtn = $("add"), go = $("go"), error = $("error");
  function inputs() { return Array.prototype.slice.call(fields.querySelectorAll("input")); }

  function renumber() {
    var rows = fields.querySelectorAll(".cm-field");
    rows.forEach(function (row, i) {
      row.querySelector("label").textContent = i + 1;
      row.querySelector("input").id = "p" + i;
      row.querySelector("label").htmlFor = "p" + i;
      row.querySelector(".cm-x").hidden = rows.length <= MIN;
    });
    addBtn.hidden = rows.length >= MAX;
  }

  function clearFieldError(row) {
    row.querySelector("input").classList.remove("bad");
    var next = row.nextElementSibling;
    if (next && next.classList.contains("cm-field-error")) next.remove();
  }

  function addField(value) {
    if (inputs().length >= MAX) return null;
    var row = el("div", "cm-field");
    var label = el("label");
    var input = el("input");
    input.type = "text"; input.autocomplete = "off"; input.spellcheck = false;
    input.placeholder = inputs().length === 0 ? "Ton profil Steam" : "Le profil d'un ami";
    input.value = value || "";
    input.addEventListener("input", function () { clearFieldError(row); });
    var x = el("button", "cm-x", "×");
    x.type = "button";
    x.setAttribute("aria-label", "Retirer ce profil");
    x.addEventListener("click", function () { clearFieldError(row); row.remove(); renumber(); });
    row.append(label, input, x);
    fields.append(row);
    renumber();
    return input;
  }

  function fieldError(index, text) {
    var row = fields.querySelectorAll(".cm-field")[index];
    if (!row) { message(error, text); return; }
    clearFieldError(row);
    row.querySelector("input").classList.add("bad");
    row.after(el("p", "cm-field-error", text));
  }

  steps.form.addEventListener("submit", function (event) {
    event.preventDefault();
    message(error, "");
    inputs().forEach(function (i) { clearFieldError(i.parentNode); });
    var values = inputs().map(function (i) { return i.value.trim(); }).filter(Boolean);
    if (values.length < MIN) { message(error, "Il faut au moins 2 profils Steam."); return; }
    store(SAVED, JSON.stringify(values));
    compare(values, values, go, function () { return "Voir nos jeux en commun"; }, fieldError,
      function (text) { message(error, text); });
  });
  addBtn.addEventListener("click", function () { var input = addField(""); if (input) input.focus(); });
  $("manual-open").addEventListener("click", function () {
    if (!inputs().length) {
      var saved = [];
      try { saved = JSON.parse(read(SAVED) || "[]").slice(0, MAX); } catch (e) { saved = []; }
      for (var i = 0; i < Math.max(MIN, saved.length); i++) addField(saved[i] || "");
    }
    step("form");
  });
  $("manual-close").addEventListener("click", function () { session ? loadFriends() : step("login"); });

  // ------------------------------------------------------------ l'affichage des résultats
  var results = $("results"), games = [], shown = 0;

  function show(data) {
    var players = $("players");
    players.replaceChildren();
    data.players.forEach(function (p) {
      var chip = el("div", "cm-player");
      var txt = el("div");
      txt.append(el("b", null, p.name), el("span", null, plural(p.games, "jeu", "jeux")));
      chip.append(avatar(p.avatar, 34), txt);
      players.append(chip);
    });
    $("count").textContent = data.total
      ? plural(data.total, "jeu multijoueur en commun", "jeux multijoueurs en commun")
      : "Aucun jeu multijoueur en commun… pour l'instant";
    var notes = [];
    if (data.pending) notes.push(plural(data.pending, "jeu est encore en analyse", "jeux sont encore en analyse") + " : relancez dans quelques minutes pour les voir.");
    if (data.total > data.games.length) notes.push("Les " + data.games.length + " plus joués sont affichés.");
    message($("note"), notes.join(" "));
    games = data.games;
    shown = 0;
    $("games").replaceChildren();
    if (!games.length) {
      $("games").append(el("p", "cm-empty", "Pas de jeu multijoueur que tout le monde possède. Les jeux gratuits comptent pourtant : essayez avec moins d'amis, ou ajoutez vos jeux hors Steam dans le bot Discord."));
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
    if (g.max && g.max > 1) tags.append(el("span", "cm-tag", "Jusqu'à " + g.max + " joueurs"));
    body.append(tags);
    if (g.hours) body.append(el("span", "cm-hours", plural(g.hours, "heure jouée", "heures jouées") + " à vous tous"));
    a.append(img, body);
    return a;
  }

  function more() {
    var target = $("games");
    games.slice(shown, shown + PAGE).forEach(function (g) { target.append(card(g)); });
    shown = Math.min(games.length, shown + PAGE);
    $("more").hidden = shown >= games.length;
  }
  $("more").addEventListener("click", more);

  var share = $("share");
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
  var hash = location.hash.slice(1);
  var notices = {
    annule: "Connexion annulée : rien n'a changé.",
    refuse: "Steam n'a pas confirmé la connexion. Réessaie.",
    expire: "Le lien de connexion a expiré. Réessaie."
  };
  if (hash.indexOf("s=") === 0) store(SESSION, decodeURIComponent(hash.slice(2)));
  if (hash) { try { history.replaceState(null, "", location.pathname + location.search); } catch (e) { /* tant pis */ } }
  session = read(SESSION);
  if (session) loadFriends();
  else step("login");
  if (notices[hash]) message($("login-error"), notices[hash]);

  // Lien partagé (?p=…) : la recherche se relance toute seule
  var params = new URLSearchParams(location.search).getAll("p").filter(Boolean).slice(0, MAX);
  if (params.length >= MIN) {
    var hidden = el("button");
    compare(params, params, hidden, function () { return ""; }, function () {},
      function (text) { message(session ? pickerError : $("login-error"), text); });
  }
})();
