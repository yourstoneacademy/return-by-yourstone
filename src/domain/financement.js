// ─── DOMAIN · Financement ───────────────────────────────────────────────────
// R-002.M — Model Freeze v1.0. Un financement (prêt) parmi plusieurs
// possibles. Règle métier à préserver : plusieurs financements sont
// possibles pour un même Investissement — createFinancements() prend
// toujours un tableau.
//
// Contrat gelé : id, libelle (renommé depuis `label` — R-002.A/R-002.L,
// pour converger vers le Model Freeze v1.0), montantInitial, duree, taux,
// adi, fraisGarantie, fraisDossier.
//
// Règle métier à préserver : capital emprunté (Financement.montantInitial)
// ≠ capital remboursé (donnée observée par Periode).
//
// Correspondance avec `bien.prets[]` legacy :
//   id             <- pret.id
//   libelle        <- pret.label
//   montantInitial <- pret.montant_emprunt
//   duree          <- pret.duree_emprunt
//   taux           <- pret.taux_emprunt
//   adi            <- pret.taux_adi
//   fraisGarantie  <- pret.frais_caution
//   fraisDossier   <- pret.frais_dossier

let _fallbackSeq = 0;

function fallbackId() {
  _fallbackSeq += 1;
  return `financement_${Date.now().toString(36)}_${_fallbackSeq.toString(36)}`;
}

export function createFinancement({
  id,
  libelle = "",
  montantInitial = "",
  duree = "",
  taux = "",
  adi = "",
  fraisGarantie = "",
  fraisDossier = "",
} = {}) {
  return {
    id: id ?? fallbackId(),
    libelle,
    montantInitial,
    duree,
    taux,
    adi,
    fraisGarantie,
    fraisDossier,
  };
}

export function createFinancements(list = []) {
  return (list || []).map((f) => createFinancement(f));
}
