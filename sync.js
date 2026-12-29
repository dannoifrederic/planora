/* Synchronisation du portefeuille avec le serveur Planora. */
(() => {
  const META = KEY + '-sync';
  const snapshot = () => JSON.stringify({projects: db.projects});
  let meta = {revision: null, dirty: false};
  let hadLocal = false;
  try {
    hadLocal = localStorage.getItem(KEY) !== null;
    meta = {...meta, ...JSON.parse(localStorage.getItem(META) || '{}')};
  } catch {}
  let last = snapshot(), busy = false, conflict = false, connected = false, timer;
  const bar = document.createElement('div');
  bar.className = 'sync-status';
  bar.innerHTML = '<span id="syncText" role="status">Connexion au planning partagé…</span><div class="tools"><button type="button" id="syncExport" class="hidden">Exporter ma copie</button><button type="button" id="syncReload" class="hidden">Charger le partagé</button><button type="button" id="syncRetry">Actualiser</button></div>';
  $('storageWarning').after(bar);
  function remember() {
    try { localStorage.setItem(META, JSON.stringify(meta)); }
    catch { $('storageWarning').classList.remove('hidden'); }
  }
  function status(message) {
    $('syncText').textContent = message;
    bar.classList.toggle('sync-conflict', conflict);
    $('syncExport').classList.toggle('hidden', !conflict);
    $('syncReload').classList.toggle('hidden', !conflict);
  }
  function applyRemote(remote) {
    if (!remote?.workspace?.projects?.length) throw Error('Portefeuille partagé indisponible');
    const projects = structuredClone(remote.workspace.projects);
    projects.forEach(p => { normalizeProject(p); schedule(p); });
    const current = projects.some(p => p.id === db.current) ? db.current : projects[0].id;
    db = {projects, current};
    meta = {revision: remote.revision, dirty: false};
    last = snapshot(); conflict = false; connected = true;
    try { localStorage.setItem(KEY, JSON.stringify(db)); } catch { $('storageWarning').classList.remove('hidden'); }
    remember(); render(); status('Synchronisé · version ' + meta.revision);
  }
  async function getRemote() {
    const response = await fetch('./api/workspace', {cache: 'no-store'});
    if (!response.ok) throw Error('Serveur indisponible');
    const data = await response.json();
    if (!Number.isInteger(data.revision)) throw Error('Réponse invalide');
    return data;
  }
  function markConflict() {
    conflict = true; connected = true; remember();
    status('Deux versions existent. Exportez votre copie avant de charger le planning partagé.');
  }
  async function push() {
    if (busy || conflict || !connected || !meta.dirty || meta.revision === null) return;
    busy = true;
    const sent = snapshot(), revision = meta.revision;
    status('Enregistrement partagé…');
    try {
      const response = await fetch('./api/workspace', {method: 'POST', headers: {'Content-Type': 'application/json'}, body: JSON.stringify({revision, workspace: JSON.parse(sent)})});
      if (response.status === 409) { markConflict(); return; }
      if (!response.ok) throw Error('Enregistrement indisponible');
      const data = await response.json();
      meta.revision = data.revision; last = sent;
      try { localStorage.setItem(KEY, JSON.stringify(db)); } catch {}
      meta.dirty = snapshot() !== sent; remember();
      status(meta.dirty ? 'Modifications en attente' : 'Synchronisé · version ' + meta.revision);
    } catch { connected = false; status('Hors connexion · modifications conservées sur cet appareil'); }
    finally { busy = false; if (meta.dirty && connected && !conflict) queue(); }
  }
  function queue() { clearTimeout(timer); timer = setTimeout(push, 600); }
  async function refresh() {
    if (location.protocol === 'file:') { status('Mode fichier · synchronisation indisponible'); return; }
    if (busy || conflict) return;
    busy = true;
    try {
      const remote = await getRemote(); connected = true;
      if (!remote.workspace) {
        if (meta.revision !== null && meta.revision !== 0) { markConflict(); return; }
        meta.revision = 0; meta.dirty = true; remember();
      } else if (meta.dirty) {
        if (meta.revision !== remote.revision) { markConflict(); return; }
      } else if (meta.revision === null && hadLocal && snapshot() !== JSON.stringify(remote.workspace)) {
        markConflict(); return;
      } else if (meta.revision !== remote.revision) {
        if (!$('overlay').classList.contains('hidden') || ['INPUT','TEXTAREA','SELECT'].includes(document.activeElement?.tagName)) {
          status('Nouvelle version disponible après votre saisie'); return;
        }
        applyRemote(remote);
      }
      if (!meta.dirty && !conflict) status('Synchronisé · version ' + meta.revision);
    } catch { connected = false; status('Serveur indisponible · copie locale'); }
    finally { busy = false; if (meta.dirty && connected && !conflict) queue(); }
  }
  $('syncExport').onclick = () => download(db, 'planora-copie-locale.json');
  $('syncReload').onclick = async () => {
    if (!confirm('Charger le planning partagé remplacera la copie locale de cet appareil. Avez-vous exporté vos modifications ?')) return;
    try { const remote = await getRemote(); applyRemote(remote); } catch { status('Chargement impossible. Votre copie locale est conservée.'); }
  };
  $('syncRetry').onclick = () => conflict ? status('Exportez votre copie ou chargez le planning partagé.') : refresh();
  window.planoraSync = {
    changed() {
      if (snapshot() === last && !meta.dirty) return;
      meta.dirty = true; remember();
      if (!conflict) { status(connected ? 'Modifications en attente' : 'Copie locale · en attente de connexion'); queue(); }
    }
  };
  refresh();
  setInterval(refresh, 10000);
  window.addEventListener('online', refresh);
})();
