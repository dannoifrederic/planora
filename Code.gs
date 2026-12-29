// Planora — à placer dans le script associé au tableau Google.
const PLANORA_SHEET = 'Planora_Donnees';

function initialiserPlanora() {
  const book = SpreadsheetApp.getActiveSpreadsheet();
  if (!book) throw new Error('Ouvrez ce script depuis votre tableau Google.');
  const props = PropertiesService.getScriptProperties();
  props.setProperty('PLANORA_SHEET_ID', book.getId());
  if (!props.getProperty('PLANORA_KEY')) {
    props.setProperty('PLANORA_KEY', Utilities.getUuid() + Utilities.getUuid());
  }
  let sheet = book.getSheetByName(PLANORA_SHEET);
  if (!sheet) {
    sheet = book.insertSheet(PLANORA_SHEET);
    sheet.getRange('A1:B1').setValues([['Révision', 0]]);
    sheet.getRange('A2').setValue('Données Planora — ne pas modifier directement');
  }
  console.log('Clé de liaison Planora : ' + props.getProperty('PLANORA_KEY'));
}

function reponsePlanora(status, body) {
  return ContentService.createTextOutput(JSON.stringify({status, body}))
    .setMimeType(ContentService.MimeType.JSON);
}

function doPost(e) {
  try {
    const request = JSON.parse(e.postData.contents);
    const props = PropertiesService.getScriptProperties();
    const key = props.getProperty('PLANORA_KEY');
    const id = props.getProperty('PLANORA_SHEET_ID');
    if (!key || !id || request.key !== key) return reponsePlanora(403, {error: 'Liaison indisponible'});
    const lock = LockService.getScriptLock();
    lock.waitLock(20000);
    try {
      const sheet = SpreadsheetApp.openById(id).getSheetByName(PLANORA_SHEET);
      if (!sheet) return reponsePlanora(503, {error: 'Tableau absent'});
      const revision = Number(sheet.getRange('B1').getValue()) || 0;
      if (request.operation === 'read') {
        const count = Number(sheet.getRange('B2').getValue()) || 0;
        const payload = count ? sheet.getRange(3, 1, count, 1).getValues().map(r => String(r[0]).slice(1)).join('') : '';
        return reponsePlanora(200, {revision, workspace: payload ? JSON.parse(payload) : null});
      }
      if (request.operation !== 'write') return reponsePlanora(400, {error: 'Opération inconnue'});
      const data = request.data;
      if (!data || !Number.isInteger(data.revision) || !data.workspace ||
          !Array.isArray(data.workspace.projects) || !data.workspace.projects.length ||
          !data.workspace.projects.every(p => p && typeof p.title === 'string' && Array.isArray(p.tasks))) {
        return reponsePlanora(400, {error: 'Données invalides'});
      }
      if (data.revision !== revision) return reponsePlanora(409, {revision});
      const payload = JSON.stringify(data.workspace);
      if (payload.length > 1500000) return reponsePlanora(400, {error: 'Portefeuille trop volumineux'});
      // Découpage sous la limite de taille d’une cellule, sans couper les paires Unicode.
      const chunks = [];
      for (let i = 0; i < payload.length;) {
        let end = Math.min(i + 30000, payload.length);
        const code = payload.charCodeAt(end - 1);
        if (end < payload.length && code >= 0xD800 && code <= 0xDBFF) end--;
        chunks.push(['#' + payload.slice(i, end)]);
        i = end;
      }
      if (sheet.getMaxRows() < chunks.length + 2) sheet.insertRowsAfter(sheet.getMaxRows(), chunks.length + 2 - sheet.getMaxRows());
      sheet.getRange(3, 1, chunks.length, 1).setValues(chunks);
      SpreadsheetApp.flush();
      sheet.getRange('A2:B2').setValues([['Données Planora — ne pas modifier directement', chunks.length]]);
      sheet.getRange('B1').setValue(revision + 1);
      SpreadsheetApp.flush();
      return reponsePlanora(200, {revision: revision + 1});
    } finally { lock.releaseLock(); }
  } catch (error) {
    return reponsePlanora(503, {error: 'Échange indisponible'});
  }
}
