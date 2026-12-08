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

// Email + Password Login Gate
async function hashPassword(str) {
  try {
    const buf = new TextEncoder().encode('BARVO_AUTH:' + str);
    const hashBuf = await crypto.subtle.digest('SHA-256', buf);
    return Array.from(new Uint8Array(hashBuf)).map(b => b.toString(16).padStart(2, '0')).join('');
  } catch {
    return btoa(unescape(encodeURIComponent(str)));
  }
}

export function showAuthScreenIfNeeded() {
  if (store.state.isLoggedIn) return;
  if (document.getElementById('auth-screen')) return;

  const isRegistered = Boolean(store.state.userPasswordHash);
  const authScreen = document.createElement('div');
  authScreen.id = 'auth-screen';
  authScreen.className = 'fixed inset-0 z-[80] bg-[#1E293B] text-white flex items-center justify-center p-5';
  authScreen.innerHTML = `
    <div class="w-full max-w-[380px] bg-[#0F172A] border border-slate-700/80 rounded-3xl p-6 shadow-2xl space-y-5">
      <div class="flex flex-col items-center text-center">
        <img src="logo.png" alt="BARVO" class="w-20 h-20 rounded-2xl border border-amber-500/40 shadow-lg mb-3" />
        <h1 class="text-[24px] font-extrabold tracking-wide text-white">BARVO</h1>
        <p class="text-[12.5px] text-amber-400 font-semibold">${isRegistered ? 'Hesabınıza Giriş Yapın' : '7 Günlük Ücretsiz Deneme Başlat'}</p>
      </div>

      <form id="form-auth-login" class="space-y-3">
        <div>
          <label class="block text-[11px] font-bold uppercase tracking-wider text-slate-400 mb-1">E-posta Adresiniz</label>
          <input id="auth-email-input" type="email" required value="" placeholder="berber@salon.com" class="w-full bg-[#1E293B] border border-slate-600 rounded-xl px-3.5 py-2.5 text-[14px] font-semibold text-white placeholder-slate-400 focus:outline-none focus:border-amber-400" />
        </div>
        <div>
          <label class="block text-[11px] font-bold uppercase tracking-wider text-slate-400 mb-1">${isRegistered ? 'Şifreniz' : 'Şifre Belirleyin'}</label>
          <input id="auth-pass-input" type="password" required minlength="4" placeholder="En az 8 karakter" class="w-full bg-[#1E293B] border border-slate-600 rounded-xl px-3.5 py-2.5 text-[14px] font-semibold text-white placeholder-slate-400 focus:outline-none focus:border-amber-400" />
        </div>
        ${!isRegistered ? `
          <div>
            <label class="block text-[11px] font-bold uppercase tracking-wider text-slate-400 mb-1">Salon Adı (İsteğe bağlı)</label>
            <input id="auth-shop-input" type="text" placeholder="Örn: Makas Berber Salonu" class="w-full bg-[#1E293B] border border-slate-600 rounded-xl px-3.5 py-2.5 text-[14px] font-semibold text-white placeholder-slate-400 focus:outline-none focus:border-amber-400" />
          </div>
        ` : ''}
        <p id="auth-error-msg" class="hidden text-[12px] font-bold text-red-400"></p>
        <button type="submit" class="w-full bg-gradient-to-r from-[#C2410C] to-[#B45309] hover:opacity-95 text-white font-extrabold py-3.5 rounded-2xl shadow-lg active:scale-95 transition mt-2">
          ${isRegistered ? '🔓 Giriş Yap' : "🚀 BARVO'ya Başla"}
        </button>
      </form>

      ${isRegistered ? `
        <div id="auth-forgot-box" class="hidden space-y-2.5 pt-3 border-t border-slate-700">
          <p class="text-[12px] font-bold text-amber-400">Şifre Sıfırlama</p>
          <div class="flex gap-2">
            <input id="forgot-email-input" type="email" placeholder="Kayıtlı e-posta adresiniz" class="flex-1 bg-[#1E293B] border border-slate-600 rounded-xl px-3 py-2 text-[13px] font-semibold text-white" />
            <button type="button" id="btn-send-reset-code" class="px-3.5 py-2 rounded-xl bg-amber-500 text-slate-950 font-bold text-[12px] shrink-0">Kod Gönder</button>
          </div>
        </div>
        <div id="auth-reset-box" class="hidden space-y-2.5 pt-2 border-t border-slate-700">
          <p class="text-[11.5px] font-semibold text-emerald-400">E-postanıza 6 haneli sıfırlama kodu gönderildi.</p>
          <input id="reset-code-input" type="text" inputmode="numeric" maxlength="6" placeholder="6 haneli kod" class="w-full bg-[#1E293B] border border-slate-600 rounded-xl px-3.5 py-2.5 text-[14px] font-bold tracking-widest text-white" />
          <input id="reset-newpass-input" type="password" minlength="4" placeholder="Yeni şifreniz (en az 4 karakter)" class="w-full bg-[#1E293B] border border-slate-600 rounded-xl px-3.5 py-2.5 text-[14px] font-semibold text-white" />
          <button type="button" id="btn-confirm-reset" class="w-full bg-emerald-600 hover:bg-emerald-700 text-white font-bold py-2.5 rounded-xl text-[13px]">Şifreyi Güncelle</button>
        </div>
        <div class="text-center">
          <button type="button" id="btn-forgot-pass" class="text-[12px] font-bold text-amber-400 hover:underline">Şifremi Unuttum</button>
        </div>
      ` : ''}
    </div>
  `;
  document.body.appendChild(authScreen);

  authScreen.querySelector('#form-auth-login')?.addEventListener('submit', async (e) => {
    e.preventDefault();
    const email = authScreen.querySelector('#auth-email-input')?.value?.trim().toLowerCase();
    const pass = authScreen.querySelector('#auth-pass-input')?.value || '';
    const errEl = authScreen.querySelector('#auth-error-msg');
    if (!email || !pass) return;

    const passHash = await hashPassword(pass);
    if (!isRegistered) {
      const shop = authScreen.querySelector('#auth-shop-input')?.value?.trim();
      store.setAuthCredentials(email, passHash);
      if (shop) store.setShopName(shop);
      authScreen.remove();
      showToast('Hoş geldiniz!', 'success');
    } else {
      if (email === (store.state.userEmail || '').toLowerCase() && passHash === store.state.userPasswordHash) {
        store.setLoggedIn(true);
        authScreen.remove();
        showToast('Tekrar hoş geldiniz!', 'success');
      } else {
        errEl.textContent = 'E-posta veya şifre hatalı!';
        errEl.classList.remove('hidden');
      }
    }
  });

  let pendingResetCode = null;
  let pendingResetEmail = null;

  authScreen.querySelector('#btn-forgot-pass')?.addEventListener('click', () => {
    authScreen.querySelector('#auth-error-msg')?.classList.add('hidden');
    authScreen.querySelector('#auth-forgot-box')?.classList.toggle('hidden');
    authScreen.querySelector('#forgot-email-input')?.focus();
  });

  authScreen.querySelector('#btn-send-reset-code')?.addEventListener('click', async () => {
    const email = authScreen.querySelector('#forgot-email-input')?.value?.trim().toLowerCase();
    const errEl = authScreen.querySelector('#auth-error-msg');
    const sendBtn = authScreen.querySelector('#btn-send-reset-code');

    if (!email || email !== (store.state.userEmail || '').toLowerCase()) {
      errEl.textContent = 'Kayıtlı e-posta adresinizle eşleşmiyor.';
      errEl.classList.remove('hidden');
      return;
    }

    errEl.classList.add('hidden');
    if (sendBtn) sendBtn.textContent = '...';

    pendingResetCode = String(Math.floor(100000 + Math.random() * 900000));
    pendingResetEmail = email;

    try {
      const resp = await fetch('https://api.emailjs.com/api/v1.0/email/send', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          service_id: 'service_fykz84o',
          template_id: 'template_0p3r1zn',
          user_id: 'UqfXl9CgkkIRcfb4W',
          template_params: {
            to_email: email,
            reset_code: pendingResetCode
          }
        })
      });
      if (!resp.ok) {
        const errTxt = await resp.text();
        throw new Error(errTxt || `HTTP ${resp.status}`);
      }
      authScreen.querySelector('#auth-forgot-box')?.classList.add('hidden');
      authScreen.querySelector('#auth-reset-box')?.classList.remove('hidden');
      showToast('Sıfırlama kodu e-postanıza gönderildi', 'success');
    } catch (err) {
      errEl.textContent = `E-posta gönderilemedi: ${err.message || 'Bağlantı hatası'}`;
      errEl.classList.remove('hidden');
      if (sendBtn) sendBtn.textContent = 'Kod Gönder';
    }
  });

  authScreen.querySelector('#btn-confirm-reset')?.addEventListener('click', async () => {
    const code = authScreen.querySelector('#reset-code-input')?.value?.trim();
    const newPass = authScreen.querySelector('#reset-newpass-input')?.value?.trim();
    const errEl = authScreen.querySelector('#auth-error-msg');

    if (!pendingResetCode || code !== pendingResetCode) {
      errEl.textContent = 'Girdiğiniz 6 haneli kod hatalı!';
      errEl.classList.remove('hidden');
      return;
    }
    if (!newPass || newPass.length < 4) {
      errEl.textContent = 'Yeni şifreniz en az 4 karakter olmalıdır.';
      errEl.classList.remove('hidden');
      return;
    }
    const newHash = await hashPassword(newPass);
    store.setAuthCredentials(pendingResetEmail, newHash);
    pendingResetCode = null;
    authScreen.remove();
    showToast('Şifreniz güncellendi ve giriş yapıldı!', 'success');
  });
}
showAuthScreenIfNeeded();
