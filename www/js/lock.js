// Verrouillage par empreinte (ou code du téléphone en secours)
import { state, save } from './store.js';
import { $, toast } from './ui.js';

const BIO = window.Capacitor?.Plugins?.NativeBiometric;
const isNative = !!window.Capacitor?.isNativePlatform?.();
export const lockSettings = () => (state.settings.lock ||= { on: false, delayMin: 1 });

let authenticating = false, hiddenAt = 0, locked = false;

function showOverlay() { $('lockScreen').hidden = false; locked = true; }
function hideOverlay() { $('lockScreen').hidden = true; locked = false; }

export async function unlock() {
  if (!lockSettings().on) return hideOverlay();
  if (!isNative || !BIO) return hideOverlay(); // navigateur : pas de biométrie
  if (authenticating) return;
  authenticating = true;
  try {
    await BIO.verifyIdentity({ title: 'Mes tâches', subtitle: 'Déverrouille pour continuer', negativeButtonText: 'Annuler', useFallback: true, fallbackTitle: 'Utiliser le code' });
    hideOverlay();
  } catch { $('lockMsg').textContent = 'Déverrouillage annulé'; }
  finally { setTimeout(() => { authenticating = false; }, 600); }
}

// Au démarrage et au retour dans l'appli
export function initLock() {
  $('lockBtn').onclick = unlock;
  if (lockSettings().on) { showOverlay(); setTimeout(unlock, 300); }
  window.Capacitor?.Plugins?.App?.addListener('appStateChange', ({ isActive }) => {
    if (!lockSettings().on || authenticating) return;
    if (!isActive) { hiddenAt = Date.now(); if (!locked) showOverlay(); return; } // masque le contenu dans les applis récentes
    const away = Date.now() - hiddenAt;
    if (away > lockSettings().delayMin * 60000) { $('lockMsg').textContent = ''; unlock(); }
    else hideOverlay();
  });
}

// Activation depuis les réglages : on vérifie que la biométrie marche avant d'activer
export async function setLock(on) {
  const s = lockSettings();
  if (!on) { s.on = false; save(); toast('Verrouillage désactivé'); return true; }
  if (!isNative || !BIO) { toast('Disponible dans l\'appli Android'); return false; }
  try {
    const a = await BIO.isAvailable({ useFallback: true });
    if (!a?.isAvailable) { toast('Aucune empreinte ni code configuré sur le téléphone'); return false; }
    authenticating = true;
    await BIO.verifyIdentity({ title: 'Activer le verrouillage', subtitle: 'Confirme avec ton empreinte', negativeButtonText: 'Annuler', useFallback: true });
    s.on = true; save(); toast('Verrouillage activé 🔒'); return true;
  } catch { toast('Activation annulée'); return false; }
  finally { setTimeout(() => { authenticating = false; }, 600); }
}
