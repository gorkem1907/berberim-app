import { store, formatDateHeader, getTodayISO } from './store.js';
import { fbSignIn, fbSignUp, fbResetPassword, fbOnAuthChange } from './firebase.js';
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

// Firebase Auth Login / Register / Reset Gate
function getFirebaseErrorMessage(err) {
  const code = err?.code || '';
  if (code === 'auth/email-already-in-use') return 'Bu e-posta adresi zaten kayıtlı! Giriş Yap sekmesini kullanın.';
  if (code === 'auth/invalid-email') return 'Geçerli bir e-posta adresi girin.';
  if (code === 'auth/weak-password') return 'Şifreniz en az 6 karakter olmalıdır.';
  if (code === 'auth/user-not-found' || code === 'auth/wrong-password' || code === 'auth/invalid-credential') {
    return 'E-posta veya şifre hatalı!';
  }
  if (code === 'auth/too-many-requests') return 'Çok fazla deneme yaptınız. Lütfen biraz bekleyin.';
  return err?.message || 'Bir hata oluştu. İnternet bağlantınızı kontrol edin.';
}

export function showAuthScreenIfNeeded() {
  if (store.state.isLoggedIn) return;
  if (document.getElementById('auth-screen')) return;

  let activeTab = 'login'; // 'login' | 'register'
  const authScreen = document.createElement('div');
  authScreen.id = 'auth-screen';
  authScreen.className = 'fixed inset-0 z-[80] bg-[#1E293B] text-white flex items-center justify-center p-5';
  authScreen.innerHTML = `
    <div class="w-full max-w-[380px] bg-[#0F172A] border border-slate-700/80 rounded-3xl p-6 shadow-2xl space-y-5">
      <div class="flex flex-col items-center text-center">
        <img src="logo.png" alt="BARVO" class="w-20 h-20 rounded-2xl border border-amber-500/40 shadow-lg mb-3" />
        <h1 class="text-[24px] font-extrabold tracking-wide text-white">BARVO</h1>
        <p id="auth-subtitle" class="text-[12.5px] text-amber-400 font-semibold">Hesabınıza Giriş Yapın</p>
      </div>

      <div class="grid grid-cols-2 gap-1.5 bg-[#1E293B] p-1 rounded-xl border border-slate-700">
        <button type="button" id="tab-auth-login" class="py-2 rounded-lg text-[13px] font-bold bg-amber-500 text-slate-950 transition">Giriş Yap</button>
        <button type="button" id="tab-auth-reg" class="py-2 rounded-lg text-[13px] font-bold text-slate-300 hover:text-white transition">Kayıt Ol</button>
      </div>

      <form id="form-auth-login" class="space-y-3">
        <div>
          <label class="block text-[11px] font-bold uppercase tracking-wider text-slate-400 mb-1">E-posta Adresiniz</label>
          <input id="auth-email-input" type="email" required value="" placeholder="berber@salon.com" class="w-full bg-[#1E293B] border border-slate-600 rounded-xl px-3.5 py-2.5 text-[14px] font-semibold text-white placeholder-slate-400 focus:outline-none focus:border-amber-400" />
        </div>
        <div>
          <label id="auth-pass-label" class="block text-[11px] font-bold uppercase tracking-wider text-slate-400 mb-1">Şifreniz</label>
          <input id="auth-pass-input" type="password" required minlength="6" placeholder="En az 6 karakter" class="w-full bg-[#1E293B] border border-slate-600 rounded-xl px-3.5 py-2.5 text-[14px] font-semibold text-white placeholder-slate-400 focus:outline-none focus:border-amber-400" />
        </div>
        <div id="auth-shop-wrap" class="hidden">
          <label class="block text-[11px] font-bold uppercase tracking-wider text-slate-400 mb-1">Salon Adı (İsteğe bağlı)</label>
          <input id="auth-shop-input" type="text" placeholder="Örn: Makas Berber Salonu" class="w-full bg-[#1E293B] border border-slate-600 rounded-xl px-3.5 py-2.5 text-[14px] font-semibold text-white placeholder-slate-400 focus:outline-none focus:border-amber-400" />
        </div>
        <p id="auth-error-msg" class="hidden text-[12px] font-bold text-red-400"></p>
        <button type="submit" id="btn-auth-submit" class="w-full bg-gradient-to-r from-[#C2410C] to-[#B45309] hover:opacity-95 text-white font-extrabold py-3.5 rounded-2xl shadow-lg active:scale-95 transition mt-2">
          🔓 Giriş Yap
        </button>
      </form>

      <div id="auth-forgot-box" class="hidden space-y-2.5 pt-3 border-t border-slate-700">
        <p class="text-[12px] font-bold text-amber-400">Şifre Sıfırlama Bağlantısı</p>
        <div class="flex gap-2">
          <input id="forgot-email-input" type="email" placeholder="Kayıtlı e-posta adresiniz" class="flex-1 bg-[#1E293B] border border-slate-600 rounded-xl px-3 py-2 text-[13px] font-semibold text-white" />
          <button type="button" id="btn-send-reset-code" class="px-3.5 py-2 rounded-xl bg-amber-500 text-slate-950 font-bold text-[12px] shrink-0">Gönder</button>
        </div>
      </div>

      <div id="auth-forgot-trigger" class="text-center">
        <button type="button" id="btn-forgot-pass" class="text-[12px] font-bold text-amber-400 hover:underline">Şifremi Unuttum</button>
      </div>
    </div>
  `;
  document.body.appendChild(authScreen);

  const tabLogin = authScreen.querySelector('#tab-auth-login');
  const tabReg = authScreen.querySelector('#tab-auth-reg');
  const subtitle = authScreen.querySelector('#auth-subtitle');
  const passLabel = authScreen.querySelector('#auth-pass-label');
  const shopWrap = authScreen.querySelector('#auth-shop-wrap');
  const submitBtn = authScreen.querySelector('#btn-auth-submit');
  const forgotTrigger = authScreen.querySelector('#auth-forgot-trigger');
  const forgotBox = authScreen.querySelector('#auth-forgot-box');
  const errEl = authScreen.querySelector('#auth-error-msg');

  const setTab = (tab) => {
    activeTab = tab;
    errEl.classList.add('hidden');
    if (tab === 'login') {
      tabLogin.className = 'py-2 rounded-lg text-[13px] font-bold bg-amber-500 text-slate-950 transition';
      tabReg.className = 'py-2 rounded-lg text-[13px] font-bold text-slate-300 hover:text-white transition';
      subtitle.textContent = 'Hesabınıza Giriş Yapın';
      passLabel.textContent = 'Şifreniz';
      shopWrap.classList.add('hidden');
      submitBtn.textContent = '🔓 Giriş Yap';
      forgotTrigger.classList.remove('hidden');
    } else {
      tabReg.className = 'py-2 rounded-lg text-[13px] font-bold bg-amber-500 text-slate-950 transition';
      tabLogin.className = 'py-2 rounded-lg text-[13px] font-bold text-slate-300 hover:text-white transition';
      subtitle.textContent = '7 Günlük Ücretsiz Deneme Başlat';
      passLabel.textContent = 'Şifre Belirleyin';
      shopWrap.classList.remove('hidden');
      submitBtn.textContent = "🚀 BARVO'ya Başla";
      forgotTrigger.classList.add('hidden');
      forgotBox.classList.add('hidden');
    }
  };

  tabLogin?.addEventListener('click', () => setTab('login'));
  tabReg?.addEventListener('click', () => setTab('register'));

  authScreen.querySelector('#form-auth-login')?.addEventListener('submit', async (e) => {
    e.preventDefault();
    const email = authScreen.querySelector('#auth-email-input')?.value?.trim().toLowerCase();
    const pass = authScreen.querySelector('#auth-pass-input')?.value || '';
    if (!email || !pass) return;

    errEl.classList.add('hidden');
    submitBtn.disabled = true;
    submitBtn.textContent = 'Lütfen bekleyin...';

    try {
      if (activeTab === 'register') {
        const shop = authScreen.querySelector('#auth-shop-input')?.value?.trim();
        const cred = await fbSignUp(email, pass);
        store.uid = cred.user.uid;
        store.setAuthCredentials(email, 'firebase');
        if (shop) store.setShopName(shop);
        authScreen.remove();
        showToast('Hoş geldiniz!', 'success');
      } else {
        const cred = await fbSignIn(email, pass);
        store.uid = cred.user.uid;
        await store.loadFromCloud(cred.user.uid);
        store.setAuthCredentials(email, 'firebase');
        authScreen.remove();
        showToast('Tekrar hoş geldiniz!', 'success');
      }
    } catch (err) {
      errEl.textContent = getFirebaseErrorMessage(err);
      errEl.classList.remove('hidden');
      submitBtn.disabled = false;
      submitBtn.textContent = activeTab === 'register' ? "🚀 BARVO'ya Başla" : '🔓 Giriş Yap';
    }
  });

  authScreen.querySelector('#btn-forgot-pass')?.addEventListener('click', () => {
    errEl.classList.add('hidden');
    forgotBox?.classList.toggle('hidden');
    authScreen.querySelector('#forgot-email-input')?.focus();
  });

  authScreen.querySelector('#btn-send-reset-code')?.addEventListener('click', async () => {
    const email = authScreen.querySelector('#forgot-email-input')?.value?.trim().toLowerCase();
    const sendBtn = authScreen.querySelector('#btn-send-reset-code');

    if (!email) {
      errEl.textContent = 'Lütfen e-posta adresinizi girin.';
      errEl.classList.remove('hidden');
      return;
    }

    errEl.classList.add('hidden');
    if (sendBtn) sendBtn.textContent = '...';

    try {
      await fbResetPassword(email);
      forgotBox?.classList.add('hidden');
      showToast('Şifre sıfırlama bağlantısı e-postanıza gönderildi!', 'success');
    } catch (err) {
      errEl.textContent = getFirebaseErrorMessage(err);
      errEl.classList.remove('hidden');
    } finally {
      if (sendBtn) sendBtn.textContent = 'Gönder';
    }
  });
}

fbOnAuthChange(async (user) => {
  if (user) {
    store.uid = user.uid;
    await store.loadFromCloud(user.uid);
    store.setLoggedIn(true);
    document.getElementById('auth-screen')?.remove();
  } else {
    store.uid = null;
    store.setLoggedIn(false);
    showAuthScreenIfNeeded();
  }
});
