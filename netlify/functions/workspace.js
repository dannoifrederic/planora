// Relais entre l'application et le tableau Google.
exports.handler = async function (event) {
  const respond = (statusCode, body) => ({
    statusCode,
    headers: {'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store'},
    body: JSON.stringify(body)
  });
  if (!['GET', 'POST'].includes(event.httpMethod)) return respond(405, {error: 'Méthode inconnue'});
  const url = process.env.PLANORA_SCRIPT_URL;
  const key = process.env.PLANORA_INTEGRATION_KEY;
  if (!url || !key) {
    const missing = [];
    if (!url) missing.push('PLANORA_SCRIPT_URL');
    if (!key) missing.push('PLANORA_INTEGRATION_KEY');
    return respond(503, {error: 'Connexion Google à configurer', variables_manquantes: missing});
  }
  try {
    let data = null;
    if (event.httpMethod === 'POST') {
      if (!event.body || event.body.length > 2000000) return respond(400, {error: 'Données invalides'});
      data = JSON.parse(event.body);
    }
    const response = await fetch(url, {
      method: 'POST',
      headers: {'Content-Type': 'application/json'},
      body: JSON.stringify({key, operation: event.httpMethod === 'GET' ? 'read' : 'write', data})
    });
    if (!response.ok) return respond(502, {error: 'Google indisponible'});
    const result = await response.json();
    return respond(result.status || 200, result.body);
  } catch {
    return respond(502, {error: 'Échange Google impossible'});
  }
};
