/* Registros locais dos Jogos do Diabo — shared/records.js
 *
 * Salva o melhor resultado de cada jogo em localStorage, para o hub
 * mostrar "Seu recorde" em cada card. Não muda nenhuma regra do jogo.
 *
 * Chave por jogo: 'diabo-records-v1:<id-do-jogo>' (id = nome da pasta).
 * Formato: { wins, plays, best, label, updatedAt }.
 *
 * NUNCA lança exceção: se localStorage não existir ou estiver bloqueado,
 * get() devolve null e save() só atualiza o objeto em memória — o jogo
 * segue funcionando normalmente.
 */
'use strict';
(function () {
  var PREFIX = 'diabo-records-v1:';

  function storage() {
    try {
      if (typeof localStorage === 'undefined') return null;
      return localStorage;
    } catch (e) { return null; }
  }
  function safe(fn, fallback) {
    try { return fn(); } catch (e) { return fallback; }
  }

  /* Devolve o registro do jogo, ou null se não houver / for inválido. */
  function get(gameId) {
    var store = storage();
    if (!store) return null;
    var raw = safe(function () { return store.getItem(PREFIX + gameId); }, null);
    if (!raw) return null;
    var rec = safe(function () { return JSON.parse(raw); }, null);
    if (!rec || typeof rec !== 'object') return null;
    return rec;
  }

  /* Registra uma partida terminada. `result`:
   *   { won: boolean, best: number, label: string, lowerIsBetter: boolean }
   * `won` soma 1 vitória; `best` só substitui o recorde se for melhor
   * (menor, quando lowerIsBetter — ex.: penalidades do Heavy 13).
   * `plays` soma 1 a cada partida. Devolve o registro resultante. */
  function save(gameId, result) {
    result = result || {};
    var rec = get(gameId) || {};
    rec.plays = (typeof rec.plays === 'number' ? rec.plays : 0) + 1;
    if (result.won) rec.wins = (typeof rec.wins === 'number' ? rec.wins : 0) + 1;
    else if (typeof rec.wins !== 'number') rec.wins = 0;
    if (typeof result.best === 'number' && isFinite(result.best)) {
      var cur = (typeof rec.best === 'number') ? rec.best : null;
      var better = cur === null ||
        (result.lowerIsBetter ? result.best < cur : result.best > cur);
      if (better) {
        rec.best = result.best;
        rec.label = result.label != null ? String(result.label) : String(result.best);
      }
    }
    rec.updatedAt = Date.now();
    var store = storage();
    if (store) safe(function () { store.setItem(PREFIX + gameId, JSON.stringify(rec)); });
    return rec;
  }

  /* Texto pronto para o hub, ex.: "12 pts · 2 vitórias". Null sem recorde. */
  function format(gameId) {
    var rec = get(gameId);
    if (!rec) return null;
    var parts = [];
    if (rec.label) parts.push(rec.label);
    else if (typeof rec.best === 'number') parts.push(String(rec.best));
    if (rec.wins > 0) parts.push(rec.wins === 1 ? '1 vitória' : rec.wins + ' vitórias');
    return parts.length ? parts.join(' · ') : null;
  }

  var api = { get: get, save: save, format: format, PREFIX: PREFIX };
  if (typeof window !== 'undefined') window.DiaboRecords = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})();
