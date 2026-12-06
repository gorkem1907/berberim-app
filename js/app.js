import { store, formatDateHeader, getTodayISO } from './store.js';
import { startNotificationScheduler, checkUpcomingAppointments, speakTurkish, checkAppUpdate } from './notifications.js';
import { processVoiceCommand } from './nlp.js';
import { renderRandevuView } from './components/randevu.js';
import { renderKasaView, lockKasa } from './components/kasa.js';
import { renderVeresiyeView } from './components/veresiye.js';
import { renderCirakView } from './components/cirak.js';
import { renderRehberView } from './components/rehber.js';
import { renderNotlarView } from './components/notlar.js';
import {
  openVoiceModal,
  openAppointmentDetailModal,
  openAddAppointmentModal,
  openTransactionModal,
  openVeresiyeModal,
  openAdvanceModal,
  openSettingsModal,
  openCustomerEditModal,
  closeModal
} from './components/modals.js';

let currentTab = 'randevu';
window.__barvoActiveTab = 'randevu';

const mainContent = document.getElementById('main-content');
const headerShopName = document.getElementById('header-shop-name');
const headerShopLogo = document.getElementById('header-shop-logo');
const headerDate = document.getElementById('header-date');

const DEFAULT_LOGO_SVG = `<img src="logo.png" alt="BARVO" class="w-full h-full object-cover" />`;

export function showToast(message, type = 'success') {
  const container = document.getElementById('toast-container');
  const el = document.createElement('div');
  const colors = type === 'success'
    ? 'bg-slate-900 text-white border-slate-700'
    : 'bg-white text-slate-900 border-stone-200 shadow-lg';

  el.className = `toast-enter px-4 py-2.5 rounded-2xl border text-[13px] font-bold shadow-xl flex items-center gap-2 ${colors}`;
  el.innerHTML = `<span>${type === 'success' ? '✅' : 'ℹ️'}</span><span>${message}</span>`;
  container.appendChild(el);
  setTimeout(() => {
    el.style.opacity = '0';
    el.style.transition = 'opacity 0.2s';
    setTimeout(() => el.remove(), 200);
  }, 2600);
}

function switchTab(tab) {
  if (currentTab === 'kasa' && tab !== 'kasa') {
    lockKasa();
  }
  currentTab = tab;
  window.__barvoActiveTab = tab;
  document.querySelectorAll('.nav-tab').forEach(btn => {
    const isActive = btn.dataset.tab === tab;
    btn.classList.toggle('text-brand-red', isActive);
    btn.classList.toggle('text-stone-400', !isActive);
  });
  const rehberBtn = document.getElementById('btn-rehber');
  if (rehberBtn) {
    rehberBtn.classList.toggle('border-brand-red', tab === 'rehber');
    rehberBtn.classList.toggle('bg-orange-50', tab === 'rehber');
  }
  const notlarBtn = document.getElementById('btn-notlar');
  if (notlarBtn) {
    notlarBtn.classList.toggle('border-brand-red', tab === 'notlar');
    notlarBtn.classList.toggle('bg-orange-50', tab === 'notlar');
  }
  render();
}

const callbacks = {
  showToast,
  openAppointmentDetail: (id) => openAppointmentDetailModal(id, showToast),
  openAddAppointment: () => openAddAppointmentModal(showToast),
  openTransactionModal: (type) => openTransactionModal(type, showToast),
  openVeresiyeModal: () => openVeresiyeModal(showToast),
  openAdvanceModal: (staffName) => openAdvanceModal(staffName, showToast),
  openCustomerEditModal: (name) => openCustomerEditModal(name, showToast)
};

function render() {
  document.title = store.state.shopName;
  headerShopName.textContent = store.state.shopName;
  if (headerShopLogo) {
    headerShopLogo.innerHTML = store.state.shopLogo
      ? `<img src="${store.state.shopLogo}" alt="Logo" class="w-full h-full object-cover" />`
      : DEFAULT_LOGO_SVG;
  }
  headerDate.textContent = formatDateHeader(getTodayISO(0));

  if (currentTab === 'randevu') {
    renderRandevuView(mainContent, callbacks);
  } else if (currentTab === 'kasa') {
    renderKasaView(mainContent, callbacks);
  } else if (currentTab === 'veresiye') {
    renderVeresiyeView(mainContent, callbacks);
  } else if (currentTab === 'cirak') {
    renderCirakView(mainContent, callbacks);
  } else if (currentTab === 'rehber') {
    renderRehberView(mainContent, callbacks);
  } else if (currentTab === 'notlar') {
    renderNotlarView(mainContent, callbacks);
  }
}

// Subscribe to store updates
store.subscribe(() => {
  render();
  checkUpcomingAppointments(showToast);
});

// Start 15/30/60-minute appointment notification scheduler
startNotificationScheduler(showToast);

// Check for app updates on startup
setTimeout(() => checkAppUpdate(showToast, false), 2500);

// Hands-Free Wake Word ("Usta") Manager
let handsFreeRecognition = null;

export function syncHandsFreeMode() {
  const banner = document.getElementById('handsfree-banner');
  const statusText = document.getElementById('handsfree-status-text');
  const enabled = Boolean(store.state.handsFreeEnabled);

  if (!enabled) {
    banner?.classList.add('hidden');
    if (window.AndroidSpeech && typeof window.AndroidSpeech.stopHandsFree === 'function') {
      try { window.AndroidSpeech.stopHandsFree(); } catch {}
    }
    if (handsFreeRecognition) {
      try { handsFreeRecognition.stop(); } catch {}
      handsFreeRecognition = null;
    }
    return;
  }

  banner?.classList.remove('hidden');

  let waitingForCommand = false;
  let wakeTimeout = null;

  const handleWakeTranscript = (transcript) => {
    const raw = (transcript || '').trim();
    const lower = raw.toLocaleLowerCase('tr-TR');
    if (!lower) return;

    let commandText = '';

    if (waitingForCommand) {
      waitingForCommand = false;
      if (wakeTimeout) { clearTimeout(wakeTimeout); wakeTimeout = null; }
      const ustaIdx = lower.indexOf('usta');
      commandText = ustaIdx !== -1
        ? raw.slice(ustaIdx + 4).replace(/^[,:\s]+/, '').trim() || raw
        : raw;
    } else {
      const ustaIdx = lower.indexOf('usta');
      if (ustaIdx === -1) return;
      const afterWake = raw.slice(ustaIdx + 4).replace(/^[,:\s]+/, '').trim();
      if (!afterWake) {
        waitingForCommand = true;
        if (statusText) statusText.textContent = 'Dinliyorum, komutunuzu söyleyin...';
        if (wakeTimeout) clearTimeout(wakeTimeout);
        wakeTimeout = setTimeout(() => {
          waitingForCommand = false;
          if (statusText) statusText.textContent = 'Eller Serbest Aktif · "Usta" deyin';
        }, 12000);
        return;
      }
      commandText = afterWake;
    }

    const res = processVoiceCommand(commandText);
    if (res.ok) {
      showToast(`${res.title}: ${res.message}`, 'success');
      speakTurkish(res.message);
      if (res.navigateTo) switchTab(res.navigateTo);
    } else {
      showToast(res.message, 'info');
    }
    if (statusText) statusText.textContent = 'Eller Serbest Aktif · "Usta" deyin';
  };

  if (window.AndroidSpeech && typeof window.AndroidSpeech.startHandsFree === 'function') {
    window.onAndroidHandsFreeResult = handleWakeTranscript;
    try { window.AndroidSpeech.startHandsFree(); } catch {}
    return;
  }

  const SpeechRecognition = window.SpeechRecognition || window.webkitSpeechRecognition;
  if (!SpeechRecognition) {
    if (statusText) statusText.textContent = 'Tarayıcı eller serbest modunu desteklemiyor';
    return;
  }

  if (handsFreeRecognition) return;
  const rec = new SpeechRecognition();
  rec.lang = 'tr-TR';
  rec.continuous = true;
  rec.interimResults = false;
  handsFreeRecognition = rec;

  rec.onresult = (event) => {
    const last = event.results[event.results.length - 1];
    if (last && last.isFinal) {
      handleWakeTranscript(last[0].transcript);
    }
  };
  rec.onend = () => {
    handsFreeRecognition = null;
    if (store.state.handsFreeEnabled) {
      setTimeout(() => syncHandsFreeMode(), 400);
    }
  };
  rec.onerror = () => {
    handsFreeRecognition = null;
  };
  try { rec.start(); } catch {}
}

document.getElementById('btn-stop-handsfree')?.addEventListener('click', () => {
  store.setHandsFreeEnabled(false);
  syncHandsFreeMode();
  showToast('Eller serbest modu kapatıldı', 'info');
});

store.subscribe(() => syncHandsFreeMode());
syncHandsFreeMode();

// Navigation bindings
document.querySelectorAll('.nav-tab').forEach(btn => {
  btn.addEventListener('click', () => switchTab(btn.dataset.tab));
});

// Center Voice FAB
document.getElementById('btn-voice-fab')?.addEventListener('click', () => {
  openVoiceModal((targetTab) => switchTab(targetTab), showToast);
});

// Settings, Rehber & Notlar Buttons
document.getElementById('btn-notlar')?.addEventListener('click', () => {
  switchTab(currentTab === 'notlar' ? 'randevu' : 'notlar');
});

document.getElementById('btn-rehber')?.addEventListener('click', () => {
  switchTab(currentTab === 'rehber' ? 'randevu' : 'rehber');
});

document.getElementById('btn-settings')?.addEventListener('click', () => {
  openSettingsModal(showToast);
});

// Backdrop click closes modal
document.getElementById('modal-backdrop')?.addEventListener('click', closeModal);

// Initial render
render();
