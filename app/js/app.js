import { store, formatDateHeader, getTodayISO } from './store.js';
import { startNotificationScheduler, checkUpcomingAppointments, speakTurkish, checkAppUpdate, requestNotificationPermission } from './notifications.js';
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
if ('Notification' in window && Notification.permission === 'default') {
  requestNotificationPermission().catch(() => {});
}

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

    // Handle pending hands-free match confirmation via voice ("evet" / "hayır")
    if (window._pendingHandsFreeMatch) {
      const lower = commandText.toLocaleLowerCase('tr-TR').trim();
      const pending = window._pendingHandsFreeMatch;
      if (lower.includes('evet') || lower.includes('tamam') || lower.includes('onayla') || lower.includes('eşleştir')) {
        window._pendingHandsFreeMatch = null;
        document.getElementById('hf-match-prompt')?.remove();
        store.addAppointment({
          ...pending.apptPayload,
          customerName: pending.matchedContact.name,
          phone: pending.matchedContact.phone || ''
        });
        store.setSelectedDate(pending.apptPayload.date);
        showToast(`${pending.matchedContact.name} ile eşleştirildi · Saat ${pending.apptPayload.time} randevu eklendi`, 'success');
        speakTurkish(`${pending.matchedContact.name} ile eşleştirildi, randevu eklendi.`);
        switchTab('randevu');
        if (statusText) statusText.textContent = 'Eller Serbest Aktif · "Usta" deyin';
        return;
      }
      if (lower.includes('hayır') || lower.includes('yeni') || lower.includes('iptal')) {
        window._pendingHandsFreeMatch = null;
        document.getElementById('hf-match-prompt')?.remove();
        store.addAppointment(pending.apptPayload);
        store.setSelectedDate(pending.apptPayload.date);
        showToast(`${pending.apptPayload.customerName} için saat ${pending.apptPayload.time} randevu eklendi`, 'success');
        speakTurkish(`${pending.apptPayload.customerName} için yeni randevu eklendi.`);
        switchTab('randevu');
        if (statusText) statusText.textContent = 'Eller Serbest Aktif · "Usta" deyin';
        return;
      }
    }

    const res = processVoiceCommand(commandText);
    if (res.ok) {
      if (res.type === 'confirm_match') {
        window._pendingHandsFreeMatch = res;
        speakTurkish(res.message + ' Evet veya hayır deyin.');
        document.getElementById('hf-match-prompt')?.remove();
        const box = document.createElement('div');
        box.id = 'hf-match-prompt';
        box.className = 'fixed top-16 left-4 right-4 z-[9999] bg-slate-900 text-white border border-amber-400/50 rounded-2xl p-4 shadow-2xl';
        box.innerHTML = `
          <div class="text-xs font-bold text-amber-400 mb-1">💡 ${res.title}</div>
          <div class="text-sm mb-3">${res.message}</div>
          <div class="flex gap-2">
            <button id="hf-btn-yes" class="flex-1 py-2 px-3 rounded-xl bg-emerald-600 text-white text-xs font-bold">✓ Evet, Eşleştir</button>
            <button id="hf-btn-no" class="flex-1 py-2 px-3 rounded-xl bg-slate-700 text-white text-xs font-bold">✕ Hayır, Yeni Ekle</button>
          </div>
        `;
        document.body.appendChild(box);
        document.getElementById('hf-btn-yes').onclick = () => {
          window._pendingHandsFreeMatch = null;
          box.remove();
          store.addAppointment({
            ...res.apptPayload,
            customerName: res.matchedContact.name,
            phone: res.matchedContact.phone || ''
          });
          store.setSelectedDate(res.apptPayload.date);
          showToast(`${res.matchedContact.name} ile eşleştirildi · Saat ${res.apptPayload.time} randevu eklendi`, 'success');
          switchTab('randevu');
        };
        document.getElementById('hf-btn-no').onclick = () => {
          window._pendingHandsFreeMatch = null;
          box.remove();
          store.addAppointment(res.apptPayload);
          store.setSelectedDate(res.apptPayload.date);
          showToast(`${res.apptPayload.customerName} için saat ${res.apptPayload.time} randevu eklendi`, 'success');
          switchTab('randevu');
        };
      } else {
        showToast(`${res.title}: ${res.message}`, 'success');
        speakTurkish(res.message);
        if (res.navigateTo) switchTab(res.navigateTo);
      }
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
