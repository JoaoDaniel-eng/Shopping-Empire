// Save na nuvem (deploy 2026-12-18): código de jogador guardado no aparelho,
// envio automático com respiro e baixar manual com comparação de datas.
// O localStorage continua sendo a fonte offline; nada é apagado sem o
// jogador escolher. Sem servidor (arquivo único), as chamadas falham em
// silêncio e o jogo segue 100% local.
export const CLOUD_CODE_KEY = 'shopping-empire-cloud-code';
export const CLOUD_SYNC_KEY = 'shopping-empire-cloud-last-sync';

export function getCloudCode(storage) {
  try { return storage?.getItem(CLOUD_CODE_KEY) || null; } catch { return null; }
}
export function setCloudCode(storage, code) {
  try {
    if (code) storage?.setItem(CLOUD_CODE_KEY, code.trim().toUpperCase());
    else storage?.removeItem(CLOUD_CODE_KEY);
  } catch { /* aparelho sem storage: segue local */ }
}
export function normalizeCode(text) {
  const clean = String(text ?? '').toUpperCase().replace(/[^A-Z0-9]/g, '');
  if (clean.length !== 12) return null;
  return `${clean.slice(0, 4)}-${clean.slice(4, 8)}-${clean.slice(8, 12)}`;
}

async function api(path, { method = 'GET', code = null, body = null } = {}) {
  const response = await fetch(path, {
    method,
    headers: {
      ...(code ? { 'x-player-code': code } : {}),
      ...(body ? { 'Content-Type': 'application/json' } : {}),
    },
    body: body ? JSON.stringify(body) : undefined,
  });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(data.error || `Servidor respondeu ${response.status}.`);
  return data;
}

export async function registerCloudCode() {
  const { code } = await api('/api/cloud/register', { method: 'POST' });
  return code;
}
export async function pushCloudSave(code, state) {
  return api('/api/cloud/save', {
    method: 'PUT',
    code,
    body: { save: state, clientUpdatedAt: state.updatedAt || Date.now() },
  });
}
export async function fetchCloudSave(code) {
  try {
    return await api('/api/cloud/save', { code });
  } catch (error) {
    if (/Nenhum save/.test(error.message)) return null;
    throw error;
  }
}
export async function deleteCloudSave(code) {
  return api('/api/cloud/save', { method: 'DELETE', code });
}

/** Compara save local x nuvem sem decidir pelo jogador. */
export function compareSaves(localUpdatedAt, cloudRecord) {
  if (!cloudRecord) return 'sem-nuvem';
  const cloudAt = cloudRecord.clientUpdatedAt || cloudRecord.updatedAt || 0;
  if (Math.abs(cloudAt - (localUpdatedAt || 0)) < 5000) return 'iguais';
  return cloudAt > (localUpdatedAt || 0) ? 'nuvem-mais-nova' : 'local-mais-novo';
}
export function formatSaveDate(ms) {
  if (!ms) return '—';
  return new Date(ms).toLocaleString('pt-BR', {
    day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit',
  });
}
