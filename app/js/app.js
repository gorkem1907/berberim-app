import { store, formatDateHeader, getTodayISO } from './store.js';
import {
  fbSignIn,
  fbSignUp,
  fbResetPassword,
  fbOnAuthChange,
  fbClaimSession,
  fbWatchSalonDoc,
  fbRegisterSalonCode,
  fbLookupSalonCode,
  fbSignOut,
  fbLoadUserState
} from './firebase.js';

const SESSION_ID = (() => {
  let id = sessionStorage.getItem('barvo_session_id');
  if (!id) {
    id = (crypto.randomUUID ? crypto.randomUUID() : 'sess_' + Math.random().toString(36).slice(2) + Date.now());
    sessionStorage.setItem('barvo_session_id', id);
  }
  return id;
})();

let unsubSalonWatch = null;
function startSalonWatch(uid) {
  if (unsubSalonWatch) { unsubSalonWatch(); unsubSalonWatch = null; }
  if (!uid) return;
  unsubSalonWatch = fbWatchSalonDoc(uid, (data) => {
    if (!store.state.staffMode && data.activeSessionId && data.activeSessionId !== SESSION_ID) {
      if (unsubSalonWatch) { unsubSalonWatch(); unsubSalonWatch = null; }
      fbSignOut();
      store.uid = null;
      store.setLoggedIn(false);
      showToast('Başka bir cihazdan giriş yapıldığı için oturumunuz kapatıldı.', 'error');
    }
  });
}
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
  headerShopName.textContent = store.state.staffMode
    ? `${store.state.shopName} • 👤 ${store.state.staffName}`
    : store.state.shopName;
  if (headerShopLogo) {
    headerShopLogo.innerHTML = store.state.shopLogo
      ? `<img src="${store.state.shopLogo}" alt="Logo" class="w-full h-full object-cover" />`
      : DEFAULT_LOGO_SVG;
  }
  headerDate.textContent = formatDateHeader(getTodayISO(0));

  const isStaff = Boolean(store.state.staffMode);
  document.querySelectorAll('.nav-btn').forEach(btn => {
    const t = btn.dataset.tab;
    if (isStaff && (t === 'kasa' || t === 'veresiye' || t === 'cirak')) {
      btn.style.display = 'none';
    } else {
      btn.style.display = '';
    }
  });
  if (isStaff && (currentTab === 'kasa' || currentTab === 'veresiye' || currentTab === 'cirak')) {
    currentTab = 'randevu';
  }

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

      <div class="grid grid-cols-3 gap-1.5 bg-[#1E293B] p-1 rounded-xl border border-slate-700">
        <button type="button" id="tab-auth-login" class="py-2 rounded-lg text-[12px] font-bold bg-amber-500 text-slate-950 transition">Giriş Yap</button>
        <button type="button" id="tab-auth-reg" class="py-2 rounded-lg text-[12px] font-bold text-slate-300 hover:text-white transition">Kayıt Ol</button>
        <button type="button" id="tab-auth-staff" class="py-2 rounded-lg text-[12px] font-bold text-slate-300 hover:text-white transition">Personel</button>
      </div>

      <form id="form-auth-login" class="space-y-3">
        <div id="auth-email-wrap">
          <label class="block text-[11px] font-bold uppercase tracking-wider text-slate-400 mb-1">E-posta Adresiniz</label>
          <input id="auth-email-input" type="email" required value="" placeholder="berber@salon.com" class="w-full bg-[#1E293B] border border-slate-600 rounded-xl px-3.5 py-2.5 text-[14px] font-semibold text-white placeholder-slate-400 focus:outline-none focus:border-amber-400" />
        </div>
        <div id="auth-saloncode-wrap" class="hidden">
          <label class="block text-[11px] font-bold uppercase tracking-wider text-slate-400 mb-1">Salon Kodu</label>
          <input id="auth-saloncode-input" type="text" placeholder="Örn: A1B2C3" class="w-full bg-[#1E293B] border border-slate-600 rounded-xl px-3.5 py-2.5 text-[14px] font-bold uppercase tracking-widest text-white placeholder-slate-400 focus:outline-none focus:border-amber-400" />
        </div>
        <div>
          <label id="auth-pass-label" class="block text-[11px] font-bold uppercase tracking-wider text-slate-400 mb-1">Şifreniz</label>
          <input id="auth-pass-input" type="password" required minlength="4" placeholder="En az 6 karakter" class="w-full bg-[#1E293B] border border-slate-600 rounded-xl px-3.5 py-2.5 text-[14px] font-semibold text-white placeholder-slate-400 focus:outline-none focus:border-amber-400" />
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
  const tabStaff = authScreen.querySelector('#tab-auth-staff');
  const emailWrap = authScreen.querySelector('#auth-email-wrap');
  const emailInput = authScreen.querySelector('#auth-email-input');
  const salonCodeWrap = authScreen.querySelector('#auth-saloncode-wrap');
  const salonCodeInput = authScreen.querySelector('#auth-saloncode-input');
  const subtitle = authScreen.querySelector('#auth-subtitle');
  const passLabel = authScreen.querySelector('#auth-pass-label');
  const passInput = authScreen.querySelector('#auth-pass-input');
  const shopWrap = authScreen.querySelector('#auth-shop-wrap');
  const submitBtn = authScreen.querySelector('#btn-auth-submit');
  const forgotTrigger = authScreen.querySelector('#auth-forgot-trigger');
  const forgotBox = authScreen.querySelector('#auth-forgot-box');
  const errEl = authScreen.querySelector('#auth-error-msg');

  const activeCls = 'py-2 rounded-lg text-[12px] font-bold bg-amber-500 text-slate-950 transition';
  const idleCls = 'py-2 rounded-lg text-[12px] font-bold text-slate-300 hover:text-white transition';

  const setTab = (tab) => {
    activeTab = tab;
    errEl.classList.add('hidden');
    tabLogin.className = tab === 'login' ? activeCls : idleCls;
    tabReg.className = tab === 'register' ? activeCls : idleCls;
    tabStaff.className = tab === 'staff' ? activeCls : idleCls;

    if (tab === 'login') {
      emailWrap.classList.remove('hidden');
      emailInput.required = true;
      salonCodeWrap.classList.add('hidden');
      salonCodeInput.required = false;
      subtitle.textContent = 'Hesabınıza Giriş Yapın';
      passLabel.textContent = 'Şifreniz';
      passInput.placeholder = 'En az 6 karakter';
      shopWrap.classList.add('hidden');
      submitBtn.textContent = '🔓 Giriş Yap';
      forgotTrigger.classList.remove('hidden');
    } else if (tab === 'register') {
      emailWrap.classList.remove('hidden');
      emailInput.required = true;
      salonCodeWrap.classList.add('hidden');
      salonCodeInput.required = false;
      subtitle.textContent = '7 Günlük Ücretsiz Deneme Başlat';
      passLabel.textContent = 'Şifre Belirleyin';
      passInput.placeholder = 'En az 6 karakter';
      shopWrap.classList.remove('hidden');
      submitBtn.textContent = "🚀 BARVO'ya Başla";
      forgotTrigger.classList.add('hidden');
      forgotBox.classList.add('hidden');
    } else {
      emailWrap.classList.add('hidden');
      emailInput.required = false;
      salonCodeWrap.classList.remove('hidden');
      salonCodeInput.required = true;
      subtitle.textContent = 'Personel Randevu Ekranı';
      passLabel.textContent = 'Personel Şifresi / Kodu';
      passInput.placeholder = 'Patronun verdiği kod';
      shopWrap.classList.add('hidden');
      submitBtn.textContent = '✂️ Personel Girişi';
      forgotTrigger.classList.add('hidden');
      forgotBox.classList.add('hidden');
    }
  };

  tabLogin?.addEventListener('click', () => setTab('login'));
  tabReg?.addEventListener('click', () => setTab('register'));
  tabStaff?.addEventListener('click', () => setTab('staff'));

  authScreen.querySelector('#form-auth-login')?.addEventListener('submit', async (e) => {
    e.preventDefault();
    const email = emailInput?.value?.trim().toLowerCase();
    const pass = passInput?.value || '';
    const salonCode = salonCodeInput?.value?.trim().toUpperCase();

    errEl.classList.add('hidden');
    submitBtn.disabled = true;
    submitBtn.textContent = 'Lütfen bekleyin...';

    try {
      if (activeTab === 'staff') {
        if (!salonCode || !pass) throw new Error('Salon kodu ve personel şifresi gerekli.');
        const codeDoc = await fbLookupSalonCode(salonCode);
        if (!codeDoc?.ownerUid) throw new Error('Geçersiz Salon Kodu!');
        const ownerState = await fbLoadUserState(codeDoc.ownerUid);
        const sub = ownerState?.subscription || {};
        const today = getTodayISO(0);
        let ownerHasPro = false;
        if (sub.plan === 'pro') {
          ownerHasPro = !sub.proExpiresAt || sub.proExpiresAt >= today;
        } else if (sub.plan === 'trial' && sub.trialStartDate) {
          const start = new Date(sub.trialStartDate);
          const diff = Math.floor((new Date(today) - start) / 86400000);
          ownerHasPro = diff < (sub.trialDays || 7);
        }
        if (!ownerHasPro) throw new Error('Salonun Pro üyeliği sona ermiş. Lütfen salon sahibine başvurun.');
        const staff = (ownerState?.staffMembers || []).find(s => s.code === pass.trim());
        if (!staff) throw new Error('Personel şifresi hatalı!');
        try { await fbSignOut(); } catch {}
        await store.loadFromCloud(codeDoc.ownerUid);
        store.setStaffSession(codeDoc.ownerUid, staff.name);
        startSalonWatch(codeDoc.ownerUid);
        authScreen.remove();
        showToast(`Hoş geldiniz, ${staff.name}!`, 'success');
        return;
      }

      if (!email || !pass) return;
      if (activeTab === 'register') {
        const shop = authScreen.querySelector('#auth-shop-input')?.value?.trim();
        const cred = await fbSignUp(email, pass);
        store.uid = cred.user.uid;
        store.state.staffMode = false;
        const myCode = cred.user.uid.slice(0, 6).toUpperCase();
        store.state.salonCode = myCode;
        await fbRegisterSalonCode(myCode, cred.user.uid, shop || store.state.shopName);
        await fbClaimSession(cred.user.uid, SESSION_ID);
        store.setAuthCredentials(email, 'firebase');
        if (shop) store.setShopName(shop);
        fetch('https://api.emailjs.com/api/v1.0/email/send', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            service_id: 'service_fykz84o',
            template_id: 'template_7bmk9ff',
            user_id: 'UqfXl9CgkkIRcfb4W',
            template_params: {
              to_email: email,
              reset_code: `BARVO'ya Hoş Geldiniz! (${shop || 'Berber Salonu'}) 7 günlük ücretsiz Pro denemeniz başladı.`
            }
          })
        }).catch(() => {});
        startSalonWatch(cred.user.uid);
        authScreen.remove();
        showToast('Hoş geldiniz!', 'success');
      } else {
        const cred = await fbSignIn(email, pass);
        store.uid = cred.user.uid;
        await store.loadFromCloud(cred.user.uid);
        store.state.staffMode = false;
        store.state.staffName = '';
        const myCode = store.state.salonCode || cred.user.uid.slice(0, 6).toUpperCase();
        store.state.salonCode = myCode;
        await fbRegisterSalonCode(myCode, cred.user.uid, store.state.shopName);
        await fbClaimSession(cred.user.uid, SESSION_ID);
        store.setAuthCredentials(email, 'firebase');
        startSalonWatch(cred.user.uid);
        authScreen.remove();
        showToast('Tekrar hoş geldiniz!', 'success');
      }
    } catch (err) {
      errEl.textContent = getFirebaseErrorMessage(err);
      errEl.classList.remove('hidden');
      submitBtn.disabled = false;
      submitBtn.textContent = activeTab === 'register' ? "🚀 BARVO'ya Başla" : (activeTab === 'staff' ? '✂️ Personel Girişi' : '🔓 Giriş Yap');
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
  if (store.state.staffMode) return;
  if (user) {
    store.uid = user.uid;
    await store.loadFromCloud(user.uid);
    store.state.staffMode = false;
    store.state.staffName = '';
    if (!store.state.salonCode) {
      store.state.salonCode = user.uid.slice(0, 6).toUpperCase();
      fbRegisterSalonCode(store.state.salonCode, user.uid, store.state.shopName);
    }
    await fbClaimSession(user.uid, SESSION_ID);
    store.setLoggedIn(true);
    startSalonWatch(user.uid);
    document.getElementById('auth-screen')?.remove();
  } else {
    if (unsubSalonWatch) { unsubSalonWatch(); unsubSalonWatch = null; }
    store.uid = null;
    store.setLoggedIn(false);
    showAuthScreenIfNeeded();
  }
});
