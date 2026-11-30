// ─── PERSISTENCE · EtudeRepository ───────────────────────────────────────────
// Sprint R-002.D §5-6. Frontière de persistance pour la collection d'Études
// (équivalent du `biens[]` / `sl_biens_v1` de Return-v3_57.jsx).
//
// Contrat : list() / get(id) / save(etude) / remove(id) / replaceAll(etudes)
// / clear() — noms repris de l'exemple conceptuel du sprint §5.
//
// Frontière de traduction : ce Repository parle Étude (Domain, R-002.A) à
// l'Application, et legacy bienEntry au stockage — il réutilise l'adaptateur
// Domain existant (etudeFromLegacyBienEntry / legacyBienEntryFromEtude)
// plutôt que d'en redéfinir un second (consigne R-002.C toujours valable :
// "ne redéfinis pas inutilement les mêmes objets").
//
// Ne calcule rien (pas de Financial Engine ici), ne contient aucune règle
// métier, aucune dépendance React/DOM.

import { createLocalStorageAdapter } from "./localStorageAdapter.js";
import { etudeFromLegacyBienEntry, legacyBienEntryFromEtude } from "../domain/adapters/legacyReturnAdapter.js";

const KEY = "sl_biens_v1";

// mergePretsById — fusionne les prêts existants et reconstruits par id,
// pour ne pas perdre un champ de prêt non modélisé par le Domain (R-002.A
// ne porte que les 7 champs prêt actuellement utilisés par le moteur).
function mergePretsById(previousPrets = [], nextPrets = []) {
  const byId = new Map((previousPrets || []).map((p) => [p.id, p]));
  return (nextPrets || []).map((p) => ({ ...(byId.get(p.id) || {}), ...p }));
}

// mergeUnknownFields — préserve les champs d'une entrée legacy non
// modélisés par le contrat Domain (§11 : "les champs inconnus doivent être
// conservés lorsqu'ils peuvent l'être"). Fusion volontairement limitée à un
// niveau (entrée, bien/hypotheses/simHypotheses, prets[] par id) — le
// niveau d'abstraction réellement nécessaire à Return aujourd'hui (§5),
// pas une fusion profonde générique.
function mergeUnknownFields(previousRaw, rebuilt) {
  if (!previousRaw || typeof previousRaw !== "object") return rebuilt;
  const merged = { ...previousRaw, ...rebuilt };
  for (const key of ["bien", "hypotheses", "simHypotheses"]) {
    if (rebuilt[key] && typeof rebuilt[key] === "object") {
      merged[key] = { ...(previousRaw[key] || {}), ...rebuilt[key] };
    }
  }
  if (rebuilt.bien?.prets && previousRaw.bien?.prets) {
    merged.bien = { ...merged.bien, prets: mergePretsById(previousRaw.bien.prets, rebuilt.bien.prets) };
  }
  return merged;
}

export function createEtudeRepository(storage) {
  const adapter = createLocalStorageAdapter(storage);

  function readRawList() {
    const list = adapter.getJSON(KEY, []);
    return Array.isArray(list) ? list : [];
  }
  function writeRawList(list) {
    adapter.setJSON(KEY, list);
  }

  return {
    // list() -> Étude[]. Une entrée non convertible (mode inconnu,
    // structure corrompue) est ignorée pour cet appel SANS crasher le
    // reste de la liste et SANS être supprimée du stockage (§11 : "ne doit
    // pas supprimer silencieusement des champs" — a fortiori une entrée
    // entière).
    list() {
      const raw = readRawList();
      const etudes = [];
      for (const entry of raw) {
        try { etudes.push(etudeFromLegacyBienEntry(entry)); }
        catch { /* entrée non convertible — volontairement ignorée, voir note ci-dessus */ }
      }
      return etudes;
    },

    // get(id) -> Étude | null.
    get(id) {
      const raw = readRawList();
      const entry = raw.find((e) => e && e.id === id);
      if (!entry) return null;
      try { return etudeFromLegacyBienEntry(entry); }
      catch { return null; }
    },

    // save(etude) -> void. Upsert par id. Ne touche jamais les autres
    // entrées de la collection (règle : "une étude ne doit pas écraser
    // silencieusement une autre étude"). Fusionne avec l'entrée legacy
    // actuellement en stockage pour le même id (pas avec un instantané
    // périmé) afin de préserver ses champs inconnus.
    save(etude) {
      const rebuilt = legacyBienEntryFromEtude(etude);
      const raw = readRawList();
      const idx = raw.findIndex((e) => e && e.id === rebuilt.id);
      const legacyEntry = idx === -1 ? rebuilt : mergeUnknownFields(raw[idx], rebuilt);
      const next = idx === -1 ? [...raw, legacyEntry] : raw.map((e, i) => (i === idx ? legacyEntry : e));
      writeRawList(next);
    },

    // remove(id) -> void. Ne touche que l'entrée ciblée.
    remove(id) {
      const raw = readRawList();
      writeRawList(raw.filter((e) => !e || e.id !== id));
    },

    // replaceAll(etudes) -> void. Remplacement intégral et AUTORITAIRE de
    // la collection (pas de fusion des champs inconnus ici — c'est le sens
    // même de "replaceAll" ; utilisé par un futur import "remplacer tout"
    // ou un reset applicatif complet, à la différence de save() qui est un
    // upsert ciblé).
    replaceAll(etudes) {
      writeRawList(etudes.map(legacyBienEntryFromEtude));
    },

    clear() {
      adapter.removeRaw(KEY);
    },

    // ── Accès bruts — nécessaires à l'import/export (§10), qui doit
    // préserver le format JSON public existant, y compris sa tolérance
    // actuelle aux entrées partiellement invalides (le handleImport
    // legacy ne valide que `Array.isArray(data.biens)`, jamais chaque
    // entrée individuellement — reproduire cette tolérance nécessite de
    // pouvoir lire/écrire la forme brute, pas uniquement des Étude Domain
    // valides). Documenté explicitement plutôt que masqué.
    listRaw() {
      return readRawList();
    },
    replaceAllRaw(rawList) {
      writeRawList(rawList);
    },
  };
}
