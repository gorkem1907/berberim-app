import { store, formatTL, getTodayISO } from '../store.js';
import { fbSignOut } from '../firebase.js';
import { processVoiceCommand } from '../nlp.js';
import { requestNotificationPermission, sendAppointmentNotification, showReminderPromptBanner, speakTurkish, checkAppUpdate, APP_VERSION } from '../notifications.js';

const modalRoot = () => document.getElementById('modal-root');
const modalBackdrop = () => document.getElementById('modal-backdrop');
const modalSheet = () => document.getElementById('modal-sheet');
const modalContent = () => document.getElementById('modal-content');

let activeRecognition = null;

export function closeModal() {
  if (activeRecognition) {
    try { activeRecognition.stop(); } catch (e) {}
    activeRecognition = null;
  }
  const backdrop = modalBackdrop();
  const sheet = modalSheet();
  backdrop.classList.remove('opacity-100');
  backdrop.classList.add('opacity-0');
  sheet.classList.remove('translate-y-0');
  sheet.classList.add('translate-y-full');
  setTimeout(() => {
    modalRoot().classList.add('hidden');
    modalContent().innerHTML = '';
  }, 260);
}

function openModalWithHtml(html) {
  modalContent().innerHTML = html;
  modalRoot().classList.remove('hidden');
  requestAnimationFrame(() => {
    modalBackdrop().classList.remove('opacity-0');
    modalBackdrop().classList.add('opacity-100');
    modalSheet().classList.remove('translate-y-full');
    modalSheet().classList.add('translate-y-0');
  });
}

async function pickFromPhonebook({ onSelect, showToast }) {
  // 1. Try native Contact Picker API (Android Chrome / supported mobile browsers)
  if ('contacts' in navigator && 'ContactsManager' in window) {
    try {
      const contacts = await navigator.contacts.select(['name', 'tel'], { multiple: false });
      if (contacts && contacts.length > 0) {
        const c = contacts[0];
        const name = (c.name && c.name[0]) || '';
        const phone = (c.tel && c.tel[0]) || '';
        onSelect({ name, phone });
        showToast('Rehberden kişi eklendi', 'success');
        return;
      }
    } catch (e) {
      // User cancelled or API unavailable; fall through to in-app picker
    }
  }

  // 2. Fallback: In-app searchable Contact Picker + .vcf import overlay
  let overlay = document.getElementById('contact-picker-overlay');
  if (overlay) overlay.remove();

  overlay = document.createElement('div');
  overlay.id = 'contact-picker-overlay';
  overlay.className = 'fixed inset-0 z-[70] bg-black/50 backdrop-blur-[2px] flex items-end justify-center';
  overlay.innerHTML = `
    <div class="w-full max-w-[430px] bg-[#F7F6F3] rounded-t-[26px] shadow-2xl max-h-[82dvh] flex flex-col p-4 pb-6">
      <div class="flex items-center justify-between mb-3">
        <div>
          <h3 class="text-[17px] font-extrabold text-slate-900">📱 Rehberden Kişi Seç</h3>
          <p class="text-[11.5px] text-stone-500">Kayıtlı kişilerden seçin veya .vcf rehber dosyası yükleyin</p>
        </div>
        <button id="close-picker-btn" class="w-8 h-8 rounded-full bg-stone-200/80 text-stone-600 font-bold flex items-center justify-center">✕</button>
      </div>

      <div class="flex gap-2 mb-3">
        <input id="picker-search" type="search" placeholder="🔍 İsim veya telefon ara..." class="flex-1 bg-white border border-stone-200 rounded-xl px-3.5 py-2.5 text-[13.5px] font-semibold focus:outline-none focus:border-brand-navy" />
        <label class="cursor-pointer bg-[#1E3A5F] hover:bg-[#162C49] text-white text-[12px] font-bold px-3 rounded-xl flex items-center gap-1 shrink-0 active:scale-95 transition">
          <span>📂 .vcf Yükle</span>
          <input id="picker-vcf-input" type="file" accept=".vcf,.vcard,text/vcard" class="hidden" />
        </label>
      </div>

      <div id="picker-list" class="flex-1 overflow-y-auto space-y-1.5 pr-0.5"></div>
    </div>
  `;
  document.body.appendChild(overlay);

  const listEl = overlay.querySelector('#picker-list');
  const searchEl = overlay.querySelector('#picker-search');

  const renderContacts = (query = '') => {
    const q = query.trim().toLocaleLowerCase('tr-TR');
    const all = store.getAllContacts().filter(c =>
      !q || c.name.toLocaleLowerCase('tr-TR').includes(q) || c.phone.replace(/\s+/g, '').includes(q.replace(/\s+/g, ''))
    );

    if (all.length === 0) {
      listEl.innerHTML = `
        <div class="bg-white rounded-2xl p-6 text-center border border-stone-200/70">
          <p class="text-stone-500 text-[13px] font-semibold">Eşleşen kişi bulunamadı.</p>
          <p class="text-stone-400 text-[11.5px] mt-1">Yukarıdaki ".vcf Yükle" ile telefon rehberinizi aktarabilirsiniz.</p>
        </div>
      `;
      return;
    }

    listEl.innerHTML = all.map(c => `
      <button type="button" data-name="${c.name.replace(/"/g, '&quot;')}" data-phone="${c.phone.replace(/"/g, '&quot;')}" class="picker-item w-full bg-white hover:bg-stone-50 border border-stone-200/70 rounded-xl px-3.5 py-2.5 flex items-center justify-between text-left active:scale-[0.99] transition">
        <div class="min-w-0">
          <p class="text-[14px] font-bold text-slate-900 truncate">${c.name}</p>
          <p class="text-[12px] font-medium text-stone-500">${c.phone || 'Numara yok'}</p>
        </div>
        <span class="text-[10.5px] font-bold px-2 py-0.5 rounded-md ${c.source === 'Rehber' ? 'bg-blue-50 text-blue-700' : 'bg-stone-100 text-stone-600'}">${c.source}</span>
      </button>
    `).join('');

    listEl.querySelectorAll('.picker-item').forEach(btn => {
      btn.addEventListener('click', () => {
        onSelect({ name: btn.dataset.name, phone: btn.dataset.phone });
        overlay.remove();
      });
    });
  };

  renderContacts();
  searchEl?.focus();
  searchEl?.addEventListener('input', (e) => renderContacts(e.target.value));

  overlay.querySelector('#close-picker-btn')?.addEventListener('click', () => overlay.remove());
  overlay.addEventListener('click', (e) => {
    if (e.target === overlay) overlay.remove();
  });

  overlay.querySelector('#picker-vcf-input')?.addEventListener('change', (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      const count = store.importVcfContacts(String(reader.result || ''));
      showToast(`${count} kişi rehberden aktarıldı`, 'success');
      renderContacts(searchEl.value);
    };
    reader.readAsText(file, 'utf-8');
  });
}

// 1. VOICE ASSISTANT MODAL ("Sesle söyle")
export function openVoiceModal(onSuccessNavigate, showToast) {
  const suggestions = [
    "Yarın saat 10'a Ahmet'e saç sakal randevusu oluştur",
    "Yarın saat 11'deki randevuyu 12'ye al",
    "Mehmet'in son randevusunu göster",
    'Burak 300 lira ödeme yaptı',
    "Ahmet'in veresiye borcu ne kadar",
    'Bugün kasaya ne kadar para girdi',
    'Çırağa 500 lira avans verdim',
    'Elektrik faturası 1240 lira'
  ];

  openModalWithHtml(`
    <div class="flex items-center justify-between py-2">
      <h2 class="text-[19px] font-extrabold text-slate-900">Sesli Asistan</h2>
      <button id="close-modal-btn" class="w-8 h-8 rounded-full bg-stone-200/70 text-stone-600 flex items-center justify-center font-bold hover:bg-stone-200">✕</button>
    </div>

    <div class="flex flex-col items-center pt-3 pb-4">
      <button id="voice-mic-btn" class="w-24 h-24 rounded-3xl bg-brand-red text-white shadow-xl shadow-orange-700/30 flex items-center justify-center hover:bg-brand-redDark active:scale-95 transition">
        <svg class="w-10 h-10" fill="none" stroke="currentColor" stroke-width="2.2" viewBox="0 0 24 24">
          <path stroke-linecap="round" stroke-linejoin="round" d="M12 1a3 3 0 00-3 3v8a3 3 0 006 0V4a3 3 0 00-3-3z" />
          <path stroke-linecap="round" stroke-linejoin="round" d="M19 10v2a7 7 0 01-14 0v-2M12 19v4M8 23h8" />
        </svg>
      </button>
      <p id="voice-status-title" class="text-[16px] font-extrabold text-slate-900 mt-3.5">Konuşarak İşlem Yap</p>
      <p id="voice-status-sub" class="text-[12px] text-stone-500 text-center mt-1 max-w-[280px]">
        Mikrofona dokunun ya da aşağıya yazın.
      </p>
    </div>

    <!-- AI Response Box (Hidden by default) -->
    <div id="voice-ai-reply" class="hidden mb-3 bg-white border border-emerald-200 rounded-2xl p-3.5 shadow-sm">
      <p id="voice-reply-title" class="text-[13px] font-extrabold text-emerald-700"></p>
      <p id="voice-reply-msg" class="text-[13px] text-slate-700 mt-0.5"></p>
      <div id="voice-match-actions" class="hidden grid grid-cols-2 gap-2 mt-3">
        <button type="button" id="btn-voice-confirm-match" class="py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-[12px] font-bold active:scale-95 transition">✓ Evet, Eşleştir</button>
        <button type="button" id="btn-voice-add-new" class="py-2 rounded-xl bg-white border border-stone-300 text-slate-700 text-[12px] font-bold hover:bg-stone-50 active:scale-95 transition">Yeni Kişi Ekle</button>
      </div>
    </div>

    <!-- Manual Input Fallback -->
    <form id="voice-text-form" class="flex gap-2 mb-4">
      <input id="voice-input" type="text" placeholder="ya da buraya yazın..." class="flex-1 bg-white border border-stone-300 rounded-xl px-3.5 py-2.5 text-[14px] font-medium text-slate-900 focus:outline-none focus:border-brand-navy" />
      <button type="submit" class="bg-[#1E3A5F] hover:bg-[#162C49] text-white font-bold text-[14px] px-4 rounded-xl active:scale-95 transition">Gönder</button>
    </form>

    <div>
      <p class="text-[11px] font-bold tracking-wider text-stone-400 uppercase mb-2">ŞÖYLE DİYEBİLİRSİNİZ</p>
      <div class="space-y-2">
        ${suggestions.map(s => `
          <button type="button" data-suggestion="${s.replace(/"/g, '&quot;')}" class="voice-suggestion-btn w-full text-left bg-white border border-stone-200/80 hover:border-stone-300 rounded-xl px-3.5 py-2.5 text-[13px] font-medium text-slate-700 active:scale-[0.99] transition">
            "${s}"
          </button>
        `).join('')}
      </div>
    </div>
  `);

  document.getElementById('close-modal-btn')?.addEventListener('click', closeModal);

  document.getElementById('detail-staff-select')?.addEventListener('change', (e) => {
    appt.staff = e.target.value;
    store.notify();
    showToast(`Personel "${appt.staff}" olarak güncellendi`, 'success');
  });





  const inputEl = document.getElementById('voice-input');
  const micBtn = document.getElementById('voice-mic-btn');
  const statusTitle = document.getElementById('voice-status-title');
  const statusSub = document.getElementById('voice-status-sub');
  const replyBox = document.getElementById('voice-ai-reply');
  const replyTitle = document.getElementById('voice-reply-title');
  const replyMsg = document.getElementById('voice-reply-msg');
  const matchActions = document.getElementById('voice-match-actions');

  const executeCommand = (cmd) => {
    const quota = store.canUseVoiceCommand();
    if (!quota.allowed) {
      closeModal();
      openProPaywallModal('Günlük 10 ücretsiz sesli komut hakkınız doldu.', showToast);
      return;
    }
    const res = processVoiceCommand(cmd);
    if (res.ok) store.incrementVoiceUsage();
    replyBox.classList.remove('hidden');
    matchActions?.classList.add('hidden');
    if (res.ok) {
      if (res.type === 'confirm_match') {
        replyBox.className = 'mb-3 bg-amber-50 border border-amber-200 rounded-2xl p-3.5 shadow-sm';
        replyTitle.className = 'text-[13px] font-extrabold text-amber-900';
        replyTitle.textContent = `💡 ${res.title}`;
        replyMsg.textContent = res.message;
        matchActions?.classList.remove('hidden');

        document.getElementById('btn-voice-confirm-match').onclick = () => {
          store.addAppointment({
            ...res.apptPayload,
            customerName: res.matchedContact.name,
            phone: res.matchedContact.phone || ''
          });
          store.setSelectedDate(res.apptPayload.date);
          showToast(`${res.matchedContact.name} ile eşleştirildi · Saat ${res.apptPayload.time} randevu eklendi`, 'success');
          onSuccessNavigate('randevu');
          closeModal();
        };

        document.getElementById('btn-voice-add-new').onclick = () => {
          store.addAppointment(res.apptPayload);
          store.setSelectedDate(res.apptPayload.date);
          showToast(`${res.apptPayload.customerName} için saat ${res.apptPayload.time} randevu eklendi`, 'success');
          onSuccessNavigate('randevu');
          closeModal();
        };
        return;
      }

      replyBox.className = 'mb-3 bg-emerald-50 border border-emerald-200 rounded-2xl p-3.5 shadow-sm';
      replyTitle.className = 'text-[13px] font-extrabold text-emerald-800';
      replyTitle.textContent = res.title;
      replyMsg.textContent = res.message;

      // Speak response if enabled
      speakTurkish(res.message);

      if (res.type === 'action' && res.navigateTo) {
        showToast(res.message, 'success');
        onSuccessNavigate(res.navigateTo);
        setTimeout(() => closeModal(), 1100);
      }
    } else {
      replyBox.className = 'mb-3 bg-red-50 border border-red-200 rounded-2xl p-3.5 shadow-sm';
      replyTitle.className = 'text-[13px] font-extrabold text-red-800';
      replyTitle.textContent = 'Anlaşılamadı';
      replyMsg.textContent = res.message;
    }
  };

  document.getElementById('voice-text-form')?.addEventListener('submit', (e) => {
    e.preventDefault();
    executeCommand(inputEl.value);
  });

  document.querySelectorAll('.voice-suggestion-btn').forEach(btn => {
    btn.addEventListener('click', () => {
      const text = btn.dataset.suggestion;
      inputEl.value = text;
      executeCommand(text);
    });
  });

  micBtn?.addEventListener('click', () => {
    // 1. Native Android APK Speech-to-Text Bridge
    if (window.AndroidSpeech && typeof window.AndroidSpeech.startListening === 'function') {
      micBtn.classList.add('mic-listening');
      statusTitle.textContent = 'Dinliyorum...';
      statusSub.textContent = 'Komutunuzu söyleyin';

      window.onAndroidSpeechResult = (transcript) => {
        micBtn.classList.remove('mic-listening');
        statusTitle.textContent = 'Dokun ve konuş';
        if (transcript) {
          inputEl.value = transcript;
          executeCommand(transcript);
        }
      };

      window.onAndroidSpeechError = () => {
        micBtn.classList.remove('mic-listening');
        statusTitle.textContent = 'Dokun ve konuş';
        statusSub.textContent = 'Ses alınamadı, tekrar deneyin ya da aşağıya yazın.';
      };

      window.AndroidSpeech.startListening();
      return;
    }

    // 2. Browser Web Speech API
    const SpeechRecognition = window.SpeechRecognition || window.webkitSpeechRecognition;
    if (!SpeechRecognition) {
      statusTitle.textContent = 'Tarayıcı desteklemiyor';
      statusSub.textContent = 'Bu tarayıcıda ses tanıma yok. Lütfen aşağıdaki kutuya yazın.';
      inputEl.focus();
      return;
    }

    if (activeRecognition) {
      activeRecognition.stop();
      return;
    }

    const recognition = new SpeechRecognition();
    recognition.lang = 'tr-TR';
    recognition.interimResults = true;
    recognition.maxAlternatives = 1;
    activeRecognition = recognition;

    recognition.onstart = () => {
      micBtn.classList.add('mic-listening');
      statusTitle.textContent = 'Dinliyorum...';
      statusSub.textContent = 'Komutunuzu söyleyin';
    };

    recognition.onresult = (event) => {
      const transcript = Array.from(event.results)
        .map(r => r[0].transcript)
        .join('');
      inputEl.value = transcript;
      if (event.results[0].isFinal) {
        executeCommand(transcript);
      }
    };

    recognition.onerror = () => {
      micBtn.classList.remove('mic-listening');
      statusTitle.textContent = 'Mikrofon izni verilmedi';
      statusSub.textContent = 'Tarayıcı ayarlarından izin verin ya da aşağıya yazın.';
      activeRecognition = null;
    };

    recognition.onend = () => {
      micBtn.classList.remove('mic-listening');
      if (statusTitle.textContent === 'Dinliyorum...') {
        statusTitle.textContent = 'Dokun ve konuş';
      }
      activeRecognition = null;
    };

    try {
      recognition.start();
    } catch (e) {
      statusTitle.textContent = 'Mikrofon başlatılamadı';
      statusSub.textContent = 'Lütfen aşağıya yazarak deneyin.';
    }
  });
}

// 2. APPOINTMENT / CUSTOMER DETAIL BOTTOM SHEET
export function openAppointmentDetailModal(apptId, showToast) {
  const appt = store.state.appointments.find(a => a.id === apptId);
  if (!appt) return;

  const cust = store.getCustomer(appt.customerName);
  const totalDebt = store.getCustomerTotalDebt(appt.customerName);
  const cleanPhone = (cust?.phone || '05320000000').replace(/\D/g, '');
  const waPhone = cleanPhone.startsWith('0') ? '90' + cleanPhone.slice(1) : cleanPhone;
  const waMsg = encodeURIComponent(`Merhaba ${appt.customerName}, ${store.state.shopName} salonumuzdaki ${formatTL(totalDebt)} bakiyenizi hatırlatmak isteriz.`);

  const paymentLabel = appt.paymentMethod === 'veresiye'
    ? 'Veresiye yazıldı'
    : appt.paymentMethod === 'kart'
      ? 'Kart ile ödendi'
      : appt.paymentMethod === 'nakit'
        ? 'Nakit ödendi'
        : 'Ödeme bekleniyor';

  openModalWithHtml(`
    <div class="flex items-start justify-between pt-1 pb-3">
      <div>
        <h2 class="text-[20px] font-extrabold text-slate-900">${appt.customerName}</h2>
        <p class="text-[13px] font-medium text-stone-500 mt-0.5">${appt.date === getTodayISO(0) ? 'Bugün' : appt.date} · ${appt.time} · ${appt.service} · ${appt.staff}</p>
      </div>
      <button id="close-modal-btn" class="w-8 h-8 rounded-full bg-stone-200/70 text-stone-600 flex items-center justify-center font-bold">✕</button>
    </div>

    ${totalDebt > 0 ? `
      <div class="bg-[#FEF7E0] border border-amber-200/80 rounded-2xl px-3.5 py-2.5 mb-3 flex items-center justify-between">
        <div class="flex items-center gap-2">
          <span class="text-[13px] font-semibold text-amber-900">Eski borcu var:</span>
          <span class="text-[15px] font-extrabold text-amber-900">${formatTL(totalDebt)}</span>
        </div>
        <button id="btn-see-debt" class="bg-white border border-amber-200 px-3 py-1 rounded-lg text-[12px] font-bold text-slate-800 shadow-xs">Gör</button>
      </div>
    ` : ''}

    <div class="grid grid-cols-2 gap-2.5 mb-3">
      <a href="tel:${cleanPhone}" class="bg-white border border-stone-200 rounded-2xl py-2.5 flex items-center justify-center gap-2 text-[14px] font-bold text-slate-800 shadow-xs hover:bg-stone-50">
        📞 Ara
      </a>
      <button type="button" id="btn-detail-hatirlat" class="bg-white border border-stone-200 rounded-2xl py-2.5 flex items-center justify-center gap-2 text-[14px] font-bold text-slate-800 shadow-xs hover:bg-stone-50 active:scale-95 transition">
        💬 Hatırlat
      </button>
    </div>

    <div class="bg-white rounded-2xl border border-stone-200/80 divide-y divide-stone-100 mb-3">
      <div class="px-4 py-2.5 flex items-center justify-between gap-2">
        <span class="text-[13.5px] font-medium text-stone-500 shrink-0">Telefon</span>
        <div class="flex items-center gap-1.5 flex-1 justify-end">
          <button type="button" id="btn-detail-pick-contact" title="Rehberden Seç" class="px-2 py-1 rounded-lg bg-stone-100 border border-stone-200 text-[12px] font-bold text-slate-700 hover:bg-stone-200 active:scale-95 transition">📱</button>
          <input id="detail-phone-input" type="tel" value="${cust?.phone || ''}" placeholder="0532 000 00 00" class="w-32 text-right bg-[#F7F6F3] border border-stone-200 rounded-lg px-2 py-1 text-[13px] font-bold text-slate-900 focus:outline-none focus:border-brand-navy" />
          <button id="btn-save-phone" class="px-2.5 py-1 rounded-lg bg-slate-900 text-white text-[11.5px] font-bold active:scale-95 transition">Kaydet</button>
        </div>
      </div>
      <div class="px-4 py-2.5 flex items-center justify-between gap-2">
        <span class="text-[13.5px] font-medium text-stone-500 shrink-0">Alınan</span>
        <div class="flex items-center gap-1.5 flex-1 justify-end">
          <input id="detail-price-input" type="number" value="${appt.price}" class="w-24 text-right bg-[#F7F6F3] border border-stone-200 rounded-lg px-2 py-1 text-[14px] font-extrabold text-slate-900 focus:outline-none focus:border-brand-navy" />
          <span class="text-[13px] font-bold text-stone-500">₺</span>
          <button id="btn-save-price" class="px-2.5 py-1 rounded-lg bg-slate-900 text-white text-[11.5px] font-bold active:scale-95 transition">Güncelle</button>
        </div>
      </div>
      <div class="px-4 py-2.5 flex items-center justify-between gap-2">
        <span class="text-[13.5px] font-medium text-stone-500 shrink-0">Personel</span>
        <select id="detail-staff-select" class="bg-[#F7F6F3] border border-stone-200 rounded-lg px-2.5 py-1 text-[13px] font-bold text-slate-900 focus:outline-none focus:border-brand-navy">
          ${Array.from(new Set(['Usta', 'Kalfa', 'Çırak', ...(store.state.staffMembers || []).map(s => s.name), appt.staff].filter(Boolean))).map(st => `
            <option value="${st}" ${appt.staff === st ? 'selected' : ''}>${st}</option>
          `).join('')}
        </select>
      </div>
      <div class="px-4 py-3 flex items-center justify-between">
        <span class="text-[13.5px] font-medium text-stone-500">Nasıl</span>
        <span class="text-[14px] font-bold text-slate-900">${paymentLabel}</span>
      </div>
    </div>

    <!-- Payment Action Switcher -->
    <div class="grid grid-cols-3 gap-2 mb-3">
      <button data-pay="nakit" class="pay-switch-btn py-2.5 rounded-xl text-[13px] font-bold border ${appt.paymentMethod === 'nakit' ? 'bg-emerald-600 text-white border-emerald-600' : 'bg-white text-slate-700 border-stone-200'}">Nakit</button>
      <button data-pay="kart" class="pay-switch-btn py-2.5 rounded-xl text-[13px] font-bold border ${appt.paymentMethod === 'kart' ? 'bg-emerald-600 text-white border-emerald-600' : 'bg-white text-slate-700 border-stone-200'}">Kart</button>
      <button data-pay="veresiye" class="pay-switch-btn py-2.5 rounded-xl text-[13px] font-bold border ${appt.paymentMethod === 'veresiye' ? 'bg-amber-500 text-white border-amber-500' : 'bg-white text-slate-700 border-stone-200'}">Veresiye</button>
    </div>

    <div class="grid grid-cols-2 gap-2">
      <button id="btn-undo-payment" class="w-full py-3 rounded-2xl bg-white border border-stone-200 text-[14px] font-bold text-slate-800 hover:bg-stone-50">
        Ödemeyi geri al
      </button>
      <button id="btn-delete-appt" class="w-full py-3 rounded-2xl bg-red-50 border border-red-200 text-[14px] font-bold text-brand-red hover:bg-red-100">
        Randevuyu sil
      </button>
    </div>
  `);

  document.getElementById('close-modal-btn')?.addEventListener('click', closeModal);

  document.getElementById('detail-staff-select')?.addEventListener('change', (e) => {
    appt.staff = e.target.value;
    store.notify();
    showToast(`Personel "${appt.staff}" olarak güncellendi`, 'success');
  });





  document.getElementById('btn-detail-hatirlat')?.addEventListener('click', () => {
    openReminderMessageModal({ name: appt.customerName, phone: cust?.phone || '' });
  });

  document.getElementById('btn-detail-pick-contact')?.addEventListener('click', () => {
    pickFromPhonebook({
      showToast,
      onSelect: ({ phone }) => {
        const inp = document.getElementById('detail-phone-input');
        if (inp && phone) inp.value = phone;
      }
    });
  });

  document.getElementById('btn-save-phone')?.addEventListener('click', () => {
    const newPhone = document.getElementById('detail-phone-input')?.value || '';
    store.updateCustomerPhone(appt.customerName, newPhone);
    showToast('Telefon numarası kaydedildi', 'success');
    openAppointmentDetailModal(appt.id, showToast);
  });

  document.getElementById('btn-save-price')?.addEventListener('click', () => {
    const newPrice = Number(document.getElementById('detail-price-input')?.value);
    if (isNaN(newPrice) || newPrice < 0) return;
    store.updateAppointmentPrice(appt.id, newPrice);
    showToast(`Fiyat ${formatTL(newPrice)} olarak güncellendi`, 'success');
  });

  document.querySelectorAll('.pay-switch-btn').forEach(btn => {
    btn.addEventListener('click', () => {
      store.updateAppointmentPayment(appt.id, btn.dataset.pay);
      showToast(`Ödeme "${btn.dataset.pay}" olarak güncellendi`, 'success');
      closeModal();
    });
  });

  document.getElementById('btn-undo-payment')?.addEventListener('click', () => {
    store.updateAppointmentPayment(appt.id, 'bekliyor');
    showToast('Ödeme geri alındı', 'info');
    closeModal();
  });

  document.getElementById('btn-delete-appt')?.addEventListener('click', () => {
    store.deleteAppointment(appt.id);
    showToast('Randevu silindi', 'info');
    closeModal();
  });

  document.getElementById('btn-see-debt')?.addEventListener('click', () => {
    closeModal();
    document.querySelector('[data-tab="veresiye"]')?.click();
  });
}

// 3. ADD APPOINTMENT MODAL
export function openAddAppointmentModal(showToast) {
  const { services, staff, selectedDate } = store.state;
  openModalWithHtml(`
    <div class="flex items-center justify-between py-2 mb-2">
      <h2 class="text-[18px] font-extrabold text-slate-900">Yeni Randevu</h2>
      <button id="close-modal-btn" class="w-8 h-8 rounded-full bg-stone-200/70 text-stone-600 flex items-center justify-center font-bold">✕</button>
    </div>
    <form id="form-new-appt" class="space-y-3">
      <div>
        <label class="text-[12px] font-bold text-stone-500">Müşteri Adı</label>
        <input id="new-appt-name" name="customerName" required placeholder="Örn: Ahmet Yılmaz" class="mt-1 w-full bg-white border border-stone-200 rounded-xl px-3.5 py-2.5 text-[14px] font-semibold" />
      </div>
      <div>
        <div class="flex items-center justify-between">
          <label class="text-[12px] font-bold text-stone-500">Telefon Numarası (İsteğe bağlı)</label>
          <button type="button" id="btn-appt-pick-contact" class="text-[11.5px] font-bold text-[#1E3A5F] hover:underline flex items-center gap-1">📱 Rehberden Çek</button>
        </div>
        <input id="new-appt-phone" name="phone" type="tel" placeholder="0532 000 00 00" class="mt-1 w-full bg-white border border-stone-200 rounded-xl px-3.5 py-2.5 text-[14px] font-semibold" />
      </div>
      <div class="grid grid-cols-2 gap-2.5">
        <div>
          <label class="text-[12px] font-bold text-stone-500">Saat</label>
          <input name="time" type="time" value="15:00" required class="mt-1 w-full bg-white border border-stone-200 rounded-xl px-3.5 py-2.5 text-[14px] font-semibold" />
        </div>
        <div>
          <label class="text-[12px] font-bold text-stone-500">Personel</label>
          <select name="staff" class="mt-1 w-full bg-white border border-stone-200 rounded-xl px-3 py-2.5 text-[14px] font-semibold">
            ${staff.map(s => `<option value="${s.name}">${s.name}</option>`).join('')}
          </select>
        </div>
      </div>
      <div class="grid grid-cols-2 gap-2.5">
        <div>
          <label class="text-[12px] font-bold text-stone-500">Hizmet</label>
          <select id="select-service" name="service" class="mt-1 w-full bg-white border border-stone-200 rounded-xl px-3 py-2.5 text-[14px] font-semibold">
            ${services.map(s => `<option value="${s.name}" data-price="${s.price}">${s.name} (${s.price} ₺)</option>`).join('')}
          </select>
        </div>
        <div>
          <label class="text-[12px] font-bold text-stone-500">Tutar (₺)</label>
          <input id="input-price" name="price" type="number" value="${services[0].price}" required class="mt-1 w-full bg-white border border-stone-200 rounded-xl px-3.5 py-2.5 text-[14px] font-semibold" />
        </div>
      </div>
      <div>
        <label class="text-[12px] font-bold text-stone-500">Ödeme Durumu</label>
        <select name="paymentMethod" class="mt-1 w-full bg-white border border-stone-200 rounded-xl px-3 py-2.5 text-[14px] font-semibold">
          <option value="bekliyor">Bekliyor (Henüz ödenmedi)</option>
          <option value="nakit">Nakit</option>
          <option value="kart">Kart</option>
          <option value="veresiye">Veresiye</option>
        </select>
      </div>
      <button type="submit" class="w-full bg-brand-red hover:bg-brand-redDark text-white font-bold py-3 rounded-2xl shadow-md mt-2">
        Randevuyu Kaydet
      </button>
    </form>
  `);

  document.getElementById('close-modal-btn')?.addEventListener('click', closeModal);

  document.getElementById('detail-staff-select')?.addEventListener('change', (e) => {
    appt.staff = e.target.value;
    store.notify();
    showToast(`Personel "${appt.staff}" olarak güncellendi`, 'success');
  });




  const serviceSelect = document.getElementById('select-service');
  const priceInput = document.getElementById('input-price');
  serviceSelect?.addEventListener('change', (e) => {
    const opt = e.target.selectedOptions[0];
    if (opt?.dataset.price) priceInput.value = opt.dataset.price;
  });

  const nameInput = document.getElementById('new-appt-name');
  const phoneInput = document.getElementById('new-appt-phone');
  document.getElementById('btn-appt-pick-contact')?.addEventListener('click', () => {
    pickFromPhonebook({
      showToast,
      onSelect: ({ name, phone }) => {
        if (name && nameInput) nameInput.value = name;
        if (phone && phoneInput) phoneInput.value = phone;
      }
    });
  });
  nameInput?.addEventListener('blur', () => {
    if (!phoneInput.value && nameInput.value.trim()) {
      const existing = store.getCustomer(nameInput.value);
      if (existing?.phone && existing.phone !== '0532 000 00 00') {
        phoneInput.value = existing.phone;
      }
    }
  });

  document.getElementById('form-new-appt')?.addEventListener('submit', (e) => {
    e.preventDefault();
    const fd = new FormData(e.target);
    store.addAppointment({
      date: selectedDate,
      time: fd.get('time'),
      staff: fd.get('staff'),
      customerName: fd.get('customerName'),
      phone: fd.get('phone'),
      service: fd.get('service'),
      price: Number(fd.get('price')),
      paymentMethod: fd.get('paymentMethod')
    });
    showToast('Yeni randevu eklendi', 'success');
    closeModal();
  });
}


// 4. TRANSACTION MODAL (+ Para Girdi / - Para Çıktı)
export function openTransactionModal(type, showToast) {
  const isIn = type === 'in';
  openModalWithHtml(`
    <div class="flex items-center justify-between py-2 mb-2">
      <h2 class="text-[18px] font-extrabold text-slate-900">${isIn ? '+ Para Girdi' : '− Para Çıktı'}</h2>
      <button id="close-modal-btn" class="w-8 h-8 rounded-full bg-stone-200/70 text-stone-600 flex items-center justify-center font-bold">✕</button>
    </div>
    <form id="form-new-tx" class="space-y-3">
      <div class="relative">
        <label class="text-[12px] font-bold text-stone-500">Açıklama / Kişi</label>
        <input id="tx-title-input" name="title" autocomplete="off" required placeholder="${isIn ? 'Örn: İsim yazın veya kişi arayın...' : 'Örn: Elektrik Faturası'}" class="mt-1 w-full bg-white border border-stone-200 rounded-xl px-3.5 py-2.5 text-[14px] font-semibold focus:outline-none focus:border-brand-navy" />
        ${isIn ? `<div id="tx-customer-suggestions" class="hidden absolute left-0 right-0 top-full mt-1 bg-white border border-stone-200 rounded-xl shadow-xl z-20 max-h-44 overflow-y-auto divide-y divide-stone-100"></div>` : ''}
      </div>

      ${isIn ? `
        <div id="tx-debt-sync-box" class="hidden bg-amber-50 border border-amber-200 rounded-2xl p-3 space-y-2">
          <div class="flex items-center justify-between">
            <p id="tx-debt-sync-text" class="text-[12.5px] font-bold text-amber-900"></p>
          </div>
          <label class="flex items-center gap-2 cursor-pointer select-none">
            <input id="tx-sync-checkbox" type="checkbox" checked class="w-4 h-4 accent-emerald-600 rounded" />
            <span class="text-[12.5px] font-bold text-slate-800">Kayıtlı kişi ile eşitle ve borcundan düş</span>
          </label>
        </div>
      ` : ''}

      <div class="grid grid-cols-2 gap-2.5">
        <div>
          <label class="text-[12px] font-bold text-stone-500">Tutar (₺)</label>
          <input id="tx-amount-input" name="amount" type="number" required placeholder="300" class="mt-1 w-full bg-white border border-stone-200 rounded-xl px-3.5 py-2.5 text-[14px] font-semibold" />
        </div>
        <div>
          <label class="text-[12px] font-bold text-stone-500">Yöntem</label>
          <select name="method" class="mt-1 w-full bg-white border border-stone-200 rounded-xl px-3 py-2.5 text-[14px] font-semibold">
            <option value="nakit">Nakit</option>
            <option value="kart">Kart</option>
          </select>
        </div>
      </div>
      <button type="submit" class="w-full ${isIn ? 'bg-emerald-700' : 'bg-brand-red'} text-white font-bold py-3 rounded-2xl shadow-md">
        Kaydet
      </button>
    </form>
  `);

  document.getElementById('close-modal-btn')?.addEventListener('click', closeModal);

  document.getElementById('detail-staff-select')?.addEventListener('change', (e) => {
    appt.staff = e.target.value;
    store.notify();
    showToast(`Personel "${appt.staff}" olarak güncellendi`, 'success');
  });





  let matchedDebtor = null;

  if (isIn) {
    const titleInput = document.getElementById('tx-title-input');
    const suggestionsBox = document.getElementById('tx-customer-suggestions');
    const syncBox = document.getElementById('tx-debt-sync-box');
    const syncText = document.getElementById('tx-debt-sync-text');
    const syncCheckbox = document.getElementById('tx-sync-checkbox');
    const amountInput = document.getElementById('tx-amount-input');

    const updateSyncBanner = (customerName) => {
      const q = customerName.trim().toLocaleLowerCase('tr-TR');
      if (!q) {
        matchedDebtor = null;
        syncBox.classList.add('hidden');
        return;
      }
      const debtors = store.getAllDebtors();
      const found = debtors.find(d => d.name.toLocaleLowerCase('tr-TR') === q) ||
                    (q.length >= 3 ? debtors.find(d => d.name.toLocaleLowerCase('tr-TR').includes(q)) : null);

      if (found && found.totalDebt > 0) {
        matchedDebtor = found;
        syncText.textContent = `💡 ${found.name} adlı kişinin ${formatTL(found.totalDebt)} borcu var. Eşitlensin mi?`;
        syncBox.classList.remove('hidden');
      } else {
        matchedDebtor = null;
        syncBox.classList.add('hidden');
      }
    };

    const renderSuggestions = (query) => {
      const q = query.trim().toLocaleLowerCase('tr-TR');
      const all = store.getAllContacts().map(c => ({
        ...c,
        debt: store.getCustomerTotalDebt(c.name)
      }));
      const filtered = all.filter(c => !q || c.name.toLocaleLowerCase('tr-TR').includes(q))
        .sort((a, b) => b.debt - a.debt);

      if (filtered.length === 0) {
        suggestionsBox.classList.add('hidden');
        return;
      }

      suggestionsBox.innerHTML = filtered.slice(0, 6).map(c => `
        <button type="button" data-name="${c.name.replace(/"/g, '&quot;')}" data-debt="${c.debt}" class="tx-suggest-item w-full px-3.5 py-2.5 text-left flex items-center justify-between hover:bg-stone-50">
          <span class="text-[13.5px] font-bold text-slate-900">${c.name}</span>
          ${c.debt > 0
            ? `<span class="text-[11.5px] font-extrabold text-amber-700 bg-amber-100 px-2 py-0.5 rounded-md">Borç: ${formatTL(c.debt)}</span>`
            : `<span class="text-[11px] font-medium text-stone-400">Kayıtlı</span>`}
        </button>
      `).join('');
      suggestionsBox.classList.remove('hidden');

      suggestionsBox.querySelectorAll('.tx-suggest-item').forEach(btn => {
        btn.addEventListener('click', () => {
          const name = btn.dataset.name;
          const debt = Number(btn.dataset.debt) || 0;
          titleInput.value = name;
          suggestionsBox.classList.add('hidden');
          updateSyncBanner(name);
          if (debt > 0 && !amountInput.value) {
            amountInput.value = debt;
          }
          if (syncCheckbox) syncCheckbox.checked = true;
        });
      });
    };

    titleInput?.addEventListener('focus', () => renderSuggestions(titleInput.value));
    titleInput?.addEventListener('input', (e) => {
      renderSuggestions(e.target.value);
      updateSyncBanner(e.target.value);
    });
    document.addEventListener('click', (e) => {
      if (!titleInput?.contains(e.target) && !suggestionsBox?.contains(e.target)) {
        suggestionsBox?.classList.add('hidden');
      }
    }, { once: false });
  }

  document.getElementById('form-new-tx')?.addEventListener('submit', (e) => {
    e.preventDefault();
    const fd = new FormData(e.target);
    const amount = Number(fd.get('amount'));
    const method = fd.get('method');
    const title = fd.get('title');
    const syncChecked = document.getElementById('tx-sync-checkbox')?.checked;

    if (isIn && matchedDebtor && syncChecked) {
      store.collectCustomerDebt(matchedDebtor.name, amount, method);
      showToast(`${matchedDebtor.name} borcundan ${formatTL(amount)} düşüldü ve kasaya eklendi`, 'success');
    } else {
      store.addTransaction({
        type,
        method,
        title,
        amount
      });
      showToast(isIn ? 'Kasaya gelir eklendi' : 'Kasadan gider düşüldü', 'success');
    }
    closeModal();
  });
}


// 5. VERESIYE ADD MODAL
export function openVeresiyeModal(showToast) {
  openModalWithHtml(`
    <div class="flex items-center justify-between py-2 mb-2">
      <h2 class="text-[18px] font-extrabold text-slate-900">Veresiye Yaz</h2>
      <button id="close-modal-btn" class="w-8 h-8 rounded-full bg-stone-200/70 text-stone-600 flex items-center justify-center font-bold">✕</button>
    </div>
    <form id="form-new-veresiye" class="space-y-3">
      <div>
        <label class="text-[12px] font-bold text-stone-500">Müşteri Adı</label>
        <input id="veresiye-name-input" name="customerName" required placeholder="Örn: Hasan Kaya" class="mt-1 w-full bg-white border border-stone-200 rounded-xl px-3.5 py-2.5 text-[14px] font-semibold" />
      </div>
      <div>
        <div class="flex items-center justify-between">
          <label class="text-[12px] font-bold text-stone-500">Telefon Numarası (İsteğe bağlı)</label>
          <button type="button" id="btn-veresiye-pick-contact" class="text-[11.5px] font-bold text-[#1E3A5F] hover:underline flex items-center gap-1">📱 Rehberden Çek</button>
        </div>
        <input id="veresiye-phone-input" name="phone" type="tel" placeholder="0532 000 00 00" class="mt-1 w-full bg-white border border-stone-200 rounded-xl px-3.5 py-2.5 text-[14px] font-semibold" />
      </div>
      <div>
        <label class="text-[12px] font-bold text-stone-500">Tutar (₺)</label>
        <input name="amount" type="number" required placeholder="200" class="mt-1 w-full bg-white border border-stone-200 rounded-xl px-3.5 py-2.5 text-[14px] font-semibold" />
      </div>
      <button type="submit" class="w-full bg-amber-500 hover:bg-amber-600 text-white font-bold py-3 rounded-2xl shadow-md">
        Veresiye Defterine Yaz
      </button>
    </form>
  `);
  document.getElementById('close-modal-btn')?.addEventListener('click', closeModal);

  document.getElementById('detail-staff-select')?.addEventListener('change', (e) => {
    appt.staff = e.target.value;
    store.notify();
    showToast(`Personel "${appt.staff}" olarak güncellendi`, 'success');
  });




  document.getElementById('btn-veresiye-pick-contact')?.addEventListener('click', () => {
    pickFromPhonebook({
      showToast,
      onSelect: ({ name, phone }) => {
        const nEl = document.getElementById('veresiye-name-input');
        const pEl = document.getElementById('veresiye-phone-input');
        if (name && nEl) nEl.value = name;
        if (phone && pEl) pEl.value = phone;
      }
    });
  });
  document.getElementById('form-new-veresiye')?.addEventListener('submit', (e) => {
    e.preventDefault();
    const fd = new FormData(e.target);
    store.addVeresiyeDebt(fd.get('customerName'), Number(fd.get('amount')), 'Veresiye', fd.get('phone') || '');
    showToast('Veresiye kaydedildi', 'success');
    closeModal();
  });
}


// 6. ADVANCE MODAL (Avans Ver)
export function openAdvanceModal(staffName, showToast) {
  openModalWithHtml(`
    <div class="flex items-center justify-between py-2 mb-2">
      <h2 class="text-[18px] font-extrabold text-slate-900">${staffName} — Avans Ver</h2>
      <button id="close-modal-btn" class="w-8 h-8 rounded-full bg-stone-200/70 text-stone-600 flex items-center justify-center font-bold">✕</button>
    </div>
    <form id="form-new-advance" class="space-y-3">
      <div>
        <label class="text-[12px] font-bold text-stone-500">Avans Tutarı (₺)</label>
        <input name="amount" type="number" required value="500" class="mt-1 w-full bg-white border border-stone-200 rounded-xl px-3.5 py-2.5 text-[14px] font-semibold" />
      </div>
      <div>
        <label class="text-[12px] font-bold text-stone-500">Not</label>
        <input name="note" value="Günlük avans" class="mt-1 w-full bg-white border border-stone-200 rounded-xl px-3.5 py-2.5 text-[14px] font-semibold" />
      </div>
      <button type="submit" class="w-full bg-slate-900 text-white font-bold py-3 rounded-2xl shadow-md">
        Avans Ver & Kasadan Düş
      </button>
    </form>
  `);
  document.getElementById('close-modal-btn')?.addEventListener('click', closeModal);

  document.getElementById('detail-staff-select')?.addEventListener('change', (e) => {
    appt.staff = e.target.value;
    store.notify();
    showToast(`Personel "${appt.staff}" olarak güncellendi`, 'success');
  });




  document.getElementById('form-new-advance')?.addEventListener('submit', (e) => {
    e.preventDefault();
    const fd = new FormData(e.target);
    store.addStaffAdvance(staffName, Number(fd.get('amount')), fd.get('note'));
    showToast(`${staffName} için avans kaydedildi`, 'success');
    closeModal();
  });
}


// 7. SETTINGS MODAL (Dükkân Adı + Bildirimler + Eller Serbest + Kasa PIN + Hizmetler & Fiyatlar)
export function openSettingsModal(showToast) {
  if (store.state.staffMode) {
    openModalWithHtml(`
      <div class="flex items-center justify-between py-2 mb-2">
        <h2 class="text-[18px] font-extrabold text-slate-900">Personel Hesabı</h2>
        <button id="close-modal-btn" class="w-8 h-8 rounded-full bg-stone-200/70 text-stone-600 flex items-center justify-center font-bold">✕</button>
      </div>
      <div class="bg-[#1E293B] text-white rounded-2xl p-4 mb-4">
        <p class="text-[11px] font-bold tracking-[0.1em] text-amber-400 uppercase">✂️ PERSONEL MODU</p>
        <p class="text-[16px] font-extrabold mt-1">👤 ${store.state.staffName || 'Personel'}</p>
        <p class="text-[12px] text-slate-300 mt-0.5">${store.state.shopName || 'BARVO Salon'} • Sadece Randevu Yetkisi</p>
      </div>
      <div class="space-y-2">
        <button id="btn-check-update" type="button" class="w-full py-2.5 rounded-xl bg-stone-100 text-slate-800 font-bold text-[13px] border border-stone-200 hover:bg-stone-200 active:scale-95 transition">
          🔄 Güncellemeleri Kontrol Et (v${APP_VERSION})
        </button>
        <button id="btn-app-logout" type="button" class="w-full py-2.5 rounded-xl bg-red-50 text-brand-red font-bold text-[13px] border border-red-200 hover:bg-red-100 active:scale-95 transition">
          🚪 Çıkış Yap (Personel: ${store.state.staffName})
        </button>
      </div>
    `);
    document.getElementById('close-modal-btn')?.addEventListener('click', closeModal);

  document.getElementById('detail-staff-select')?.addEventListener('change', (e) => {
    appt.staff = e.target.value;
    store.notify();
    showToast(`Personel "${appt.staff}" olarak güncellendi`, 'success');
  });
    document.getElementById('btn-check-update')?.addEventListener('click', () => {
      checkAppUpdate(showToast);
    });
    document.getElementById('btn-app-logout')?.addEventListener('click', () => {
      store.clearStaffSession();
      localStorage.removeItem('berber_app_state_v1');
      closeModal();
      location.reload();
    });
    return;
  }

  const services = store.state.services || [];
  const notifEnabled = store.state.notificationsEnabled !== false;
  const leadMins = Number(store.state.reminderLeadMinutes) || 60;
  const reminderTemplate = store.state.reminderTemplate || "Merhaba {musteri}, {sure} sonra saat {saat}'te {salon} salonumuzda {hizmet} randevunuz olduğunu hatırlatmak isteriz. Görüşmek üzere!";
  const handsFreeEnabled = Boolean(store.state.handsFreeEnabled);
  const kasaPin = store.state.kasaPin || '';
  const permStatus = ('Notification' in window) ? Notification.permission : 'unsupported';

  openModalWithHtml(`
    <div class="flex items-center justify-between py-2 mb-2">
      <h2 class="text-[18px] font-extrabold text-slate-900">Dükkân Ayarları</h2>
      <button id="close-modal-btn" class="w-8 h-8 rounded-full bg-stone-200/70 text-stone-600 flex items-center justify-center font-bold">✕</button>
    </div>
    <form id="form-settings" class="space-y-4">
      <!-- Elite BARVO Pro Status Card -->
      <div id="settings-pro-card" class="bg-[#1E293B] text-white rounded-2xl p-4 shadow-md flex items-center justify-between gap-3 cursor-pointer active:scale-[0.99] transition">
        <div>
          <p class="text-[11px] font-bold tracking-[0.1em] text-amber-400 uppercase">
            ${store.state.subscription?.plan === 'pro' ? '👑 BARVO PRO AKTİF' : store.isPro() ? `👑 ÜCRETSİZ DENEME · ${store.getTrialDaysLeft()} GÜN KALDI` : '🆓 ÜCRETSİZ PLAN'}
          </p>
          <p class="text-[14px] font-extrabold mt-0.5">
            ${store.state.subscription?.plan === 'pro' ? `Bitiş: ${store.state.subscription?.proExpiresAt || 'Aktif'} (${store.getProDaysLeft()} gün kaldı)` : 'Sınırsız Sesli Asistan & WhatsApp Hatırlatma'}
          </p>
        </div>
        <span class="px-3 py-1.5 rounded-xl bg-amber-500 text-slate-950 text-[12px] font-extrabold shrink-0">
          ${store.state.subscription?.plan === 'pro' ? 'Planım' : 'Pro’ya Geç'}
        </span>
      </div>

      <div>
        <label class="text-[12px] font-bold text-stone-500">Berber Salonu Adı</label>
        <input name="shopName" value="${store.state.shopName}" class="mt-1 w-full bg-white border border-stone-200 rounded-xl px-3.5 py-2.5 text-[14px] font-semibold" />
      </div>

      <!-- Shop Logo Uploader -->
      <div class="bg-white border border-stone-200/80 rounded-2xl p-3.5 flex items-center justify-between gap-3">
        <div class="flex items-center gap-3 min-w-0">
          <div id="settings-logo-preview" class="w-11 h-11 rounded-xl bg-[#F7F6F3] border border-stone-200 flex items-center justify-center overflow-hidden shrink-0">
            ${store.state.shopLogo
              ? `<img src="${store.state.shopLogo}" alt="Logo" class="w-full h-full object-cover" />`
              : `<span class="text-xl">💈</span>`
            }
          </div>
          <div class="min-w-0">
            <p class="text-[13.5px] font-extrabold text-slate-900">Salon Logosu</p>
            <p class="text-[11px] text-stone-500 truncate">Üst başlıkta görünecek logo</p>
          </div>
        </div>
        <div class="flex items-center gap-1.5 shrink-0">
          <label class="cursor-pointer px-3 py-2 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-[12px] font-bold active:scale-95 transition">
            📷 Yükle
            <input id="settings-logo-input" type="file" accept="image/*" class="hidden" />
          </label>
          ${store.state.shopLogo ? `
            <button type="button" id="btn-remove-logo" class="px-2.5 py-2 rounded-xl bg-red-50 text-brand-red text-[12px] font-bold hover:bg-red-100">Sil</button>
          ` : ''}
        </div>
      </div>

      <!-- Appointment Notifications & WhatsApp Prompt Section -->
      <div class="bg-white border border-stone-200/80 rounded-2xl p-3.5 space-y-2.5">
        <div class="flex items-center justify-between">
          <div>
            <p class="text-[13.5px] font-extrabold text-slate-900">🔔 Randevu Hatırlatmaları</p>
            <p class="text-[11.5px] text-stone-500">Uygulama kapalıyken bile uyar & WhatsApp sor</p>
          </div>
          <input id="settings-notif-toggle" type="checkbox" ${notifEnabled ? 'checked' : ''} class="w-5 h-5 accent-brand-red rounded cursor-pointer" />
        </div>
        <div>
          <label class="text-[11px] font-bold text-stone-400 uppercase">Ne kadar önce uyarsın?</label>
          <select id="settings-lead-mins" class="mt-1 w-full bg-[#F4F3EF] border border-stone-200 rounded-xl px-3 py-2 text-[13px] font-bold text-slate-900">
            <option value="15" ${leadMins === 15 ? 'selected' : ''}>15 dakika önce</option>
            <option value="30" ${leadMins === 30 ? 'selected' : ''}>30 dakika önce</option>
            <option value="60" ${leadMins === 60 ? 'selected' : ''}>1 saat önce</option>
            <option value="120" ${leadMins === 120 ? 'selected' : ''}>2 saat önce</option>
            <option value="180" ${leadMins === 180 ? 'selected' : ''}>3 saat önce</option>
            <option value="240" ${leadMins === 240 ? 'selected' : ''}>4 saat önce</option>
            <option value="300" ${leadMins === 300 ? 'selected' : ''}>5 saat önce</option>
            <option value="360" ${leadMins === 360 ? 'selected' : ''}>6 saat önce</option>
          </select>
        </div>
        <div>
          <label class="text-[11px] font-bold text-stone-400 uppercase">WhatsApp Hatırlatma Şablonu</label>
          <textarea id="settings-reminder-template" name="reminderTemplate" rows="3" class="mt-1 w-full bg-[#F4F3EF] border border-stone-200 rounded-xl px-3 py-2 text-[12.5px] font-medium text-slate-900 resize-none">${reminderTemplate}</textarea>
          <p class="text-[10.5px] text-stone-400 mt-0.5">Değişkenler: {musteri}, {saat}, {sure}, {hizmet}, {salon}</p>
        </div>
        <div class="flex items-center gap-2 pt-1">
          <button type="button" id="btn-enable-browser-notif" class="flex-1 py-2 rounded-xl bg-stone-100 hover:bg-stone-200 text-slate-800 text-[12px] font-bold transition">
            ${permStatus === 'granted' ? '✅ İzin Açık' : '📲 Bildirim İzni'}
          </button>
          <button type="button" id="btn-test-notif" class="flex-1 py-2 rounded-xl bg-amber-50 hover:bg-amber-100 text-amber-800 border border-amber-200 text-[12px] font-bold transition">
            🔔 Test Et
          </button>
        </div>
      </div>

      <!-- Hands-Free Wake Word ("Usta") Section -->
      <div class="bg-white border border-stone-200/80 rounded-2xl p-3.5 space-y-2.5">
        <div class="flex items-center justify-between">
          <div>
            <p class="text-[13.5px] font-extrabold text-slate-900">🎙️ Eller Serbest ("Usta") Modu</p>
            <p class="text-[11.5px] text-stone-500">Ekrana dokunmadan "Usta ..." diyerek komut ver</p>
          </div>
          <input id="settings-handsfree-toggle" type="checkbox" ${handsFreeEnabled ? 'checked' : ''} class="w-5 h-5 accent-brand-red rounded cursor-pointer" />
        </div>
        <div class="flex items-center justify-between pt-2 border-t border-stone-100">
          <div>
            <p class="text-[13px] font-bold text-slate-900">🔊 Sesli Geri Bildirim</p>
            <p class="text-[11px] text-stone-500">İşlem sonucunu sesli olarak oku</p>
          </div>
          <input id="settings-voice-feedback-toggle" type="checkbox" ${store.state.voiceFeedbackEnabled !== false ? 'checked' : ''} class="w-5 h-5 accent-brand-red rounded cursor-pointer" />
        </div>
        <p class="text-[10.5px] text-stone-400">Eller serbest modu varsayılan kapalıdır. Açıkken üstte mikrofon göstergesi görünür.</p>
      </div>

      <!-- Kasa PIN Lock Section -->
      <div class="bg-white border border-stone-200/80 rounded-2xl p-3.5">
        <label class="text-[13px] font-extrabold text-slate-900">🔒 Kasa PIN Kilidi (İsteğe bağlı)</label>
        <p class="text-[11px] text-stone-500 mb-1.5">Ortak tablette kasa bilgilerini gizlemek için PIN koyun (boş = kilitsiz)</p>
        <input id="settings-kasa-pin" name="kasaPin" type="password" inputmode="numeric" maxlength="6" value="${kasaPin}" placeholder="Örn: 1234" class="w-full bg-[#F4F3EF] border border-stone-200 rounded-xl px-3.5 py-2 text-[14px] font-bold tracking-widest" />
      </div>

      <div>
        <div class="flex items-center justify-between mb-1.5">
          <label class="text-[12px] font-bold text-stone-500 uppercase tracking-wider">Hizmetler & Fiyatlar</label>
          <button type="button" id="btn-add-service-row" class="text-[12px] font-bold text-brand-red hover:underline">+ Hizmet Ekle</button>
        </div>
        <div id="services-editor-list" class="space-y-2">
          ${services.map(s => `
            <div class="service-row flex items-center gap-2" data-id="${s.id}">
              <input type="text" value="${s.name}" placeholder="Hizmet adı" class="svc-name flex-1 bg-white border border-stone-200 rounded-xl px-3 py-2 text-[13px] font-semibold" />
              <div class="relative w-24 shrink-0">
                <input type="number" value="${s.price}" placeholder="0" class="svc-price w-full bg-white border border-stone-200 rounded-xl pl-2.5 pr-6 py-2 text-[13px] font-bold text-right" />
                <span class="absolute right-2.5 top-1/2 -translate-y-1/2 text-[12px] font-bold text-stone-400">₺</span>
              </div>
              <button type="button" class="btn-remove-svc w-8 h-8 rounded-xl bg-red-50 text-brand-red font-bold text-sm shrink-0 hover:bg-red-100">✕</button>
            </div>
          `).join('')}
        </div>
      </div>

      <button type="submit" class="w-full bg-slate-900 hover:bg-slate-800 text-white font-bold py-3 rounded-2xl shadow-md">Ayarları Kaydet</button>
    </form>

    ${!store.state.staffMode ? `
      <div class="pt-4 mt-4 border-t border-stone-200 space-y-2.5">
        <div class="flex items-center justify-between">
          <p class="text-[12px] font-extrabold uppercase tracking-wider text-slate-700">✂️ Personel Yönetimi (Pro)</p>
          <span class="text-[11px] font-bold bg-amber-100 text-amber-900 px-2 py-0.5 rounded-lg">Salon Kodu: ${store.state.salonCode || (store.uid ? store.uid.slice(0, 6).toUpperCase() : '-')}</span>
        </div>
        <div class="flex gap-1.5">
          <input id="staff-name-input" type="text" placeholder="Personel Adı" class="flex-1 min-w-0 bg-stone-50 border border-stone-200 rounded-xl px-2.5 py-2 text-[12.5px] font-semibold" />
          <input id="staff-code-input" type="text" placeholder="Şifre ata" class="w-24 bg-stone-50 border border-stone-200 rounded-xl px-2.5 py-2 text-[12.5px] font-semibold" />
          <button id="btn-add-staff" type="button" class="px-3 py-2 rounded-xl bg-slate-900 text-white font-bold text-[12px] shrink-0">Ekle</button>
        </div>
        <div class="space-y-1.5">
          ${(store.state.staffMembers || []).map(s => `
            <div class="flex items-center justify-between bg-stone-50 border border-stone-200 rounded-xl px-3 py-1.5 text-[12.5px]">
              <span class="font-bold text-slate-800">👤 ${s.name} <span class="text-slate-400 font-normal">(Şifre: ${s.code})</span></span>
              <button type="button" class="btn-remove-staff text-red-600 font-bold text-[11px]" data-id="${s.id}">Sil</button>
            </div>
          `).join('')}
        </div>
      </div>
    ` : ''}

    <div class="pt-4 mt-4 border-t border-stone-200 space-y-2">
      <button id="btn-check-update" type="button" class="w-full py-2.5 rounded-xl bg-stone-100 text-slate-800 font-bold text-[13px] border border-stone-200 hover:bg-stone-200 active:scale-95 transition">
        🔄 Güncellemeleri Kontrol Et (v${APP_VERSION})
      </button>
      ${!store.state.staffMode ? `
        <button id="btn-reset-kasa" type="button" class="w-full py-2.5 rounded-xl bg-amber-50 text-amber-800 font-bold text-[13px] border border-amber-200 hover:bg-amber-100 active:scale-95 transition">
          Kasayı Sıfırla
        </button>
      ` : ''}
      <button id="btn-app-logout" type="button" class="w-full py-2.5 rounded-xl bg-red-50 text-brand-red font-bold text-[13px] border border-red-200 hover:bg-red-100 active:scale-95 transition">
        🚪 Çıkış Yap (${store.state.staffMode ? 'Personel: ' + store.state.staffName : (store.state.userEmail || 'Hesap')})
      </button>
    </div>
  `);

  document.getElementById('close-modal-btn')?.addEventListener('click', closeModal);

  document.getElementById('detail-staff-select')?.addEventListener('change', (e) => {
    appt.staff = e.target.value;
    store.notify();
    showToast(`Personel "${appt.staff}" olarak güncellendi`, 'success');
  });


  document.getElementById('settings-pro-card')?.addEventListener('click', () => {
    openProPaywallModal('', showToast);
  });

  document.getElementById('settings-logo-input')?.addEventListener('change', (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      const img = new Image();
      img.onload = () => {
        const maxSide = 160;
        let w = img.width;
        let h = img.height;
        if (w > maxSide || h > maxSide) {
          if (w > h) {
            h = Math.round((h * maxSide) / w);
            w = maxSide;
          } else {
            w = Math.round((w * maxSide) / h);
            h = maxSide;
          }
        }
        const canvas = document.createElement('canvas');
        canvas.width = w;
        canvas.height = h;
        const ctx = canvas.getContext('2d');
        ctx.drawImage(img, 0, 0, w, h);
        const dataUrl = canvas.toDataURL('image/png');
        store.setShopLogo(dataUrl);
        showToast('Salon logosu güncellendi', 'success');
        openSettingsModal(showToast);
      };
      img.src = String(reader.result || '');
    };
    reader.readAsDataURL(file);
  });

  document.getElementById('btn-remove-logo')?.addEventListener('click', () => {
    store.setShopLogo('');
    showToast('Logo kaldırıldı', 'info');
    openSettingsModal(showToast);
  });

  document.getElementById('settings-notif-toggle')?.addEventListener('change', (e) => {
    store.setNotificationsEnabled(e.target.checked);
    showToast(e.target.checked ? 'Randevu bildirimleri açıldı' : 'Bildirimler kapatıldı', 'info');
  });

  document.getElementById('settings-lead-mins')?.addEventListener('change', (e) => {
    store.setReminderLeadMinutes(Number(e.target.value));
    showToast(`Hatırlatma süresi ${e.target.value} dk önce olarak ayarlandı`, 'success');
  });

  document.getElementById('settings-handsfree-toggle')?.addEventListener('change', (e) => {
    store.setHandsFreeEnabled(e.target.checked);
    showToast(e.target.checked ? 'Eller serbest modu ("Usta") açıldı' : 'Eller serbest modu kapatıldı', 'info');
  });

  document.getElementById('settings-voice-feedback-toggle')?.addEventListener('change', (e) => {
    store.setVoiceFeedbackEnabled(e.target.checked);
    showToast(e.target.checked ? 'Sesli geri bildirim açıldı' : 'Sesli geri bildirim kapatıldı', 'info');
  });

  document.getElementById('btn-enable-browser-notif')?.addEventListener('click', async (e) => {
    const res = await requestNotificationPermission();
    if (res === 'granted') {
      e.target.textContent = '✅ İzin Açık';
      showToast('Bildirim izni verildi', 'success');
    } else if (res === 'unsupported') {
      showToast('Uygulama içi uyarı aktif', 'info');
    } else {
      showToast('Tarayıcı ayarlarından bildirim izni verin', 'info');
    }
  });

  document.getElementById('btn-test-notif')?.addEventListener('click', () => {
    const mins = Number(store.state.reminderLeadMinutes) || 60;
    const label = mins >= 60 ? `${Math.round(mins / 60)} saat` : `${mins} dk`;
    const sampleAppt = store.state.appointments[0] || { id: 'test', customerName: 'Ahmet Yılmaz', time: '15:30', service: 'Saç + Sakal' };
    showReminderPromptBanner({ appt: sampleAppt, leadLabel: label, showToast });
  });

  const listEl = document.getElementById('services-editor-list');
  const bindRemoveButtons = () => {
    listEl?.querySelectorAll('.btn-remove-svc').forEach(btn => {
      btn.onclick = () => btn.closest('.service-row')?.remove();
    });
  };
  bindRemoveButtons();

  document.getElementById('btn-add-service-row')?.addEventListener('click', () => {
    const row = document.createElement('div');
    row.className = 'service-row flex items-center gap-2';
    row.dataset.id = 's_' + Date.now();
    row.innerHTML = `
      <input type="text" placeholder="Yeni hizmet" class="svc-name flex-1 bg-white border border-stone-200 rounded-xl px-3 py-2 text-[13px] font-semibold" />
      <div class="relative w-24 shrink-0">
        <input type="number" value="250" class="svc-price w-full bg-white border border-stone-200 rounded-xl pl-2.5 pr-6 py-2 text-[13px] font-bold text-right" />
        <span class="absolute right-2.5 top-1/2 -translate-y-1/2 text-[12px] font-bold text-stone-400">₺</span>
      </div>
      <button type="button" class="btn-remove-svc w-8 h-8 rounded-xl bg-red-50 text-brand-red font-bold text-sm shrink-0 hover:bg-red-100">✕</button>
    `;
    listEl?.appendChild(row);
    bindRemoveButtons();
  });

  document.getElementById('form-settings')?.addEventListener('submit', (e) => {
    e.preventDefault();
    const fd = new FormData(e.target);
    store.setShopName(fd.get('shopName'));
    store.setKasaPin(fd.get('kasaPin') || '');
    store.setReminderTemplate(fd.get('reminderTemplate') || '');

    const updatedServices = [];
    listEl?.querySelectorAll('.service-row').forEach(row => {
      const name = row.querySelector('.svc-name')?.value?.trim();
      const price = Number(row.querySelector('.svc-price')?.value) || 0;
      if (name) {
        updatedServices.push({ id: row.dataset.id, name, price });
      }
    });
    if (updatedServices.length > 0) {
      store.updateServices(updatedServices);
    }

    showToast('Ayarlar ve fiyatlar kaydedildi', 'success');
    closeModal();
  });

  document.getElementById('btn-check-update')?.addEventListener('click', () => {
    checkAppUpdate(showToast, true);
  });

  document.getElementById('btn-reset-kasa')?.addEventListener('click', () => {
    store.resetKasa();
    showToast('Kasa sıfırlandı', 'info');
    closeModal();
  });

  document.getElementById('btn-add-staff')?.addEventListener('click', () => {
    if (!store.isPro()) {
      showToast('Personel Yönetimi sadece Pro üyelere özeldir!', 'error');
      return;
    }
    const maxStaff = store.state.subscription?.plan === 'pro'
      ? (store.state.subscription?.maxStaff ?? 2)
      : 2;
    if (maxStaff === 0) {
      showToast('Paketiniz sadece Patron hesabıdır (+1/+2 Personel paketi gerekir).', 'error');
      return;
    }
    if ((store.state.staffMembers || []).length >= maxStaff) {
      showToast(`Paketinizdeki maksimum personel (${maxStaff}) sınırına ulaştınız!`, 'error');
      return;
    }
    const name = document.getElementById('staff-name-input')?.value?.trim();
    const code = document.getElementById('staff-code-input')?.value?.trim();
    if (!name || !code) {
      showToast('Personel adı ve şifre girin', 'error');
      return;
    }
    if ((store.state.staffMembers || []).some(s => s.code === code)) {
      showToast('Bu kod başka bir personelde kullanılıyor, farklı bir kod girin!', 'error');
      return;
    }
    store.addStaffMember(name, code);
    showToast(`${name} eklendi!`, 'success');
    openSettingsModal(showToast);
  });

  document.querySelectorAll('.btn-remove-staff').forEach(btn => {
    btn.addEventListener('click', () => {
      store.removeStaffMember(btn.dataset.id);
      openSettingsModal(showToast);
    });
  });

  document.getElementById('btn-app-logout')?.addEventListener('click', async () => {
    if (store.state.staffMode) {
      store.clearStaffSession();
    } else {
      try { await fbSignOut(); } catch {}
    }
    localStorage.removeItem('berber_app_state_v1');
    closeModal();
    location.reload();
  });
}


// 8. REMINDER MESSAGE MODAL (Empty custom message box for Hatırlat)
export function openReminderMessageModal({ name, phone }) {
  const cleanPhone = (phone || '').replace(/\D/g, '');
  const waPhone = cleanPhone.startsWith('0') ? '90' + cleanPhone.slice(1) : cleanPhone;

  let overlay = document.getElementById('reminder-msg-overlay');
  if (overlay) overlay.remove();

  overlay = document.createElement('div');
  overlay.id = 'reminder-msg-overlay';
  overlay.className = 'fixed inset-0 z-[75] bg-black/50 backdrop-blur-[2px] flex items-end justify-center';
  overlay.innerHTML = `
    <div class="w-full max-w-[430px] bg-[#F7F6F3] rounded-t-[26px] shadow-2xl p-4 pb-6 space-y-3">
      <div class="flex items-center justify-between">
        <div>
          <h3 class="text-[17px] font-extrabold text-slate-900">💬 Mesaj Gönder</h3>
          <p class="text-[12px] font-medium text-stone-500">${name}${phone ? ` · ${phone}` : ''}</p>
        </div>
        <button id="close-reminder-btn" class="w-8 h-8 rounded-full bg-stone-200/80 text-stone-600 font-bold flex items-center justify-center">✕</button>
      </div>

      <textarea id="reminder-msg-input" rows="4" placeholder="Göndermek istediğiniz mesajı yazın..." class="w-full bg-white border border-stone-200 rounded-2xl p-3.5 text-[14px] font-medium text-slate-900 focus:outline-none focus:border-brand-navy resize-none"></textarea>

      <div class="grid grid-cols-2 gap-2.5">
        <button id="btn-send-sms" type="button" class="py-3 rounded-2xl bg-white border border-stone-200 text-slate-800 text-[13.5px] font-bold hover:bg-stone-50 active:scale-95 transition">
          ✉️ SMS Gönder
        </button>
        <button id="btn-send-whatsapp" type="button" class="py-3 rounded-2xl bg-emerald-600 hover:bg-emerald-700 text-white text-[13.5px] font-bold shadow-sm active:scale-95 transition">
          💬 WhatsApp Gönder
        </button>
      </div>
    </div>
  `;
  document.body.appendChild(overlay);

  const textarea = overlay.querySelector('#reminder-msg-input');
  textarea?.focus();

  overlay.querySelector('#close-reminder-btn')?.addEventListener('click', () => overlay.remove());
  overlay.addEventListener('click', (e) => {
    if (e.target === overlay) overlay.remove();
  });

  overlay.querySelector('#btn-send-whatsapp')?.addEventListener('click', () => {
    const text = encodeURIComponent(textarea.value.trim());
    window.open(`https://wa.me/${waPhone}?text=${text}`, '_blank', 'noopener');
    overlay.remove();
  });

  overlay.querySelector('#btn-send-sms')?.addEventListener('click', () => {
    const text = encodeURIComponent(textarea.value.trim());
    window.location.href = `sms:${cleanPhone}?body=${text}`;
    overlay.remove();
  });
}

// 9. CUSTOMER ADD / EDIT MODAL (for Rehber)
export function openCustomerEditModal(customerName, showToast) {
  const existing = customerName ? store.getCustomer(customerName) : null;
  const totalDebt = existing ? store.getCustomerTotalDebt(existing.name) : 0;

  openModalWithHtml(`
    <div class="flex items-center justify-between py-2 mb-2">
      <h2 class="text-[18px] font-extrabold text-slate-900">${existing ? existing.name : 'Yeni Müşteri Ekle'}</h2>
      <button id="close-modal-btn" class="w-8 h-8 rounded-full bg-stone-200/70 text-stone-600 flex items-center justify-center font-bold">✕</button>
    </div>

    ${existing && totalDebt > 0 ? `
      <div class="bg-[#FEF7E0] border border-amber-200 rounded-2xl px-3.5 py-2.5 mb-3 flex items-center justify-between">
        <div>
          <p class="text-[11.5px] font-bold text-amber-900">Güncel Borç</p>
          <p class="text-[17px] font-extrabold text-amber-900">${formatTL(totalDebt)}</p>
        </div>
        <button type="button" id="btn-cust-collect-all" class="px-3 py-1.5 rounded-xl bg-slate-900 text-white text-[12px] font-bold active:scale-95 transition">Tamamını Tahsil Et</button>
      </div>
    ` : ''}

    <form id="form-cust-edit" class="space-y-3">
      <div class="relative">
        <label class="text-[12px] font-bold text-stone-500">Müşteri Adı</label>
        <input id="cust-edit-name" name="name" autocomplete="off" required value="${existing ? existing.name : ''}" placeholder="Örn: Görkem Yiğit" class="mt-1 w-full bg-white border border-stone-200 rounded-xl px-3.5 py-2.5 text-[14px] font-semibold" />
        <div id="cust-phonebook-suggestions" class="hidden absolute left-0 right-0 top-full mt-1 bg-white border border-stone-200 rounded-xl shadow-xl z-20 max-h-44 overflow-y-auto divide-y divide-stone-100"></div>
      </div>
      <div>
        <div class="flex items-center justify-between">
          <label class="text-[12px] font-bold text-stone-500">Telefon Numarası</label>
          <button type="button" id="btn-cust-pick-contact" class="text-[11.5px] font-bold text-[#1E3A5F] hover:underline">📱 Rehberden Çek</button>
        </div>
        <input id="cust-edit-phone" name="phone" type="tel" value="${existing ? (existing.phone || '') : ''}" placeholder="0532 000 00 00" class="mt-1 w-full bg-white border border-stone-200 rounded-xl px-3.5 py-2.5 text-[14px] font-semibold" />
      </div>
      ${!existing ? `
        <div>
          <label class="text-[12px] font-bold text-stone-500">Başlangıç Veresiye Borcu (İsteğe bağlı, ₺)</label>
          <input name="initialDebt" type="number" value="0" class="mt-1 w-full bg-white border border-stone-200 rounded-xl px-3.5 py-2.5 text-[14px] font-semibold" />
        </div>
      ` : ''}
      <button type="submit" class="w-full bg-slate-900 hover:bg-slate-800 text-white font-bold py-3 rounded-2xl shadow-md">
        ${existing ? 'Değişiklikleri Kaydet' : 'Müşteriyi Kaydet'}
      </button>
      ${existing ? `
        <button type="button" id="btn-cust-delete" class="w-full py-2.5 rounded-2xl bg-red-50 border border-red-200 text-brand-red font-bold text-[13.5px] hover:bg-red-100 active:scale-95 transition">
          🗑️ Müşteriyi Rehberden Sil
        </button>
      ` : ''}
    </form>
  `);

  document.getElementById('close-modal-btn')?.addEventListener('click', closeModal);

  document.getElementById('detail-staff-select')?.addEventListener('change', (e) => {
    appt.staff = e.target.value;
    store.notify();
    showToast(`Personel "${appt.staff}" olarak güncellendi`, 'success');
  });

  const custNameInput = document.getElementById('cust-edit-name');
  const custPhoneInput = document.getElementById('cust-edit-phone');
  const custSuggestBox = document.getElementById('cust-phonebook-suggestions');

  const renderCustSuggestions = (items) => {
    if (!custSuggestBox) return;
    if (!items || items.length === 0) {
      custSuggestBox.classList.add('hidden');
      return;
    }
    custSuggestBox.innerHTML = items.map(c => `
      <button type="button" data-name="${c.name.replace(/"/g, '&quot;')}" data-phone="${c.phone.replace(/"/g, '&quot;')}" class="cust-pb-item w-full px-3.5 py-2.5 text-left flex items-center justify-between hover:bg-stone-50">
        <span class="text-[13.5px] font-bold text-slate-900">📱 ${c.name}</span>
        <span class="text-[12px] font-semibold text-stone-500">${c.phone}</span>
      </button>
    `).join('');
    custSuggestBox.classList.remove('hidden');

    custSuggestBox.querySelectorAll('.cust-pb-item').forEach(btn => {
      btn.addEventListener('click', () => {
        if (custNameInput) custNameInput.value = btn.dataset.name;
        if (custPhoneInput) custPhoneInput.value = btn.dataset.phone;
        custSuggestBox.classList.add('hidden');
      });
    });
  };

  custNameInput?.addEventListener('input', (e) => {
    const q = e.target.value.trim();
    if (q.length < 2) {
      custSuggestBox?.classList.add('hidden');
      return;
    }
    if (window.AndroidContacts && typeof window.AndroidContacts.searchContacts === 'function') {
      window.onBarvoContactSuggestions = (jsonStr) => {
        try {
          const list = JSON.parse(jsonStr || '[]');
          renderCustSuggestions(list);
        } catch {
          custSuggestBox?.classList.add('hidden');
        }
      };
      window.AndroidContacts.searchContacts(q, 'onBarvoContactSuggestions');
    } else {
      const qLower = q.toLocaleLowerCase('tr-TR');
      const localMatches = (store.state.phonebook || []).filter(p =>
        p.name.toLocaleLowerCase('tr-TR').includes(qLower)
      ).slice(0, 6);
      renderCustSuggestions(localMatches);
    }
  });




  document.getElementById('btn-cust-pick-contact')?.addEventListener('click', () => {
    pickFromPhonebook({
      showToast,
      onSelect: ({ name, phone }) => {
        const nEl = document.getElementById('cust-edit-name');
        const pEl = document.getElementById('cust-edit-phone');
        if (name && nEl && !nEl.value) nEl.value = name;
        if (phone && pEl) pEl.value = phone;
      }
    });
  });

  document.getElementById('btn-cust-collect-all')?.addEventListener('click', () => {
    if (!existing) return;
    store.collectCustomerDebt(existing.name, totalDebt, 'nakit');
    showToast(`${existing.name} borcu tahsil edildi`, 'success');
    closeModal();
  });

  document.getElementById('btn-cust-delete')?.addEventListener('click', () => {
    if (!existing) return;
    store.deleteCustomer(existing.name);
    showToast(`${existing.name} rehberden silindi`, 'info');
    closeModal();
  });

  document.getElementById('form-cust-edit')?.addEventListener('submit', (e) => {
    e.preventDefault();
    const fd = new FormData(e.target);
    const newName = String(fd.get('name') || '').trim();
    const newPhone = String(fd.get('phone') || '').trim();

    if (existing) {
      const oldName = existing.name;
      existing.name = newName;
      existing.phone = newPhone || existing.phone;
      if (oldName !== newName) {
        store.state.appointments.forEach(a => {
          if (a.customerName.toLowerCase() === oldName.toLowerCase()) a.customerName = newName;
        });
      }
      store.notify();
      showToast('Müşteri bilgileri güncellendi', 'success');
    } else {
      const debt = Number(fd.get('initialDebt')) || 0;
      if (!store.canAddCustomer()) {
        closeModal();
        openProPaywallModal('Ücretsiz planda en fazla 30 müşteri kaydedebilirsiniz.', showToast);
        return;
      }
      const cust = store.ensureCustomer(newName, newPhone);
      if (debt > 0) cust.oldDebt = (cust.oldDebt || 0) + debt;
      store.notify();
      showToast('Yeni müşteri rehbere eklendi', 'success');
    }
    closeModal();
  });
}

// 10. ELITE BARVO PRO PAYWALL MODAL
function getDeviceCode() {
  if (store.uid) {
    return store.uid.slice(0, 4).toUpperCase();
  }
  const key = 'barvo_device_code_v1';
  let code = '';
  try { code = localStorage.getItem(key) || ''; } catch {}
  if (!code || code.length !== 4) {
    const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
    code = Array.from({ length: 4 }, () => chars[Math.floor(Math.random() * chars.length)]).join('');
    try { localStorage.setItem(key, code); } catch {}
  }
  return code;
}

function computeProSignature(deviceCode) {
  const secret = 'BARVO_PRO_2026_KEY';
  let hash = 0;
  const str = deviceCode.toUpperCase() + ':' + secret;
  for (let i = 0; i < str.length; i++) {
    hash = ((hash << 5) - hash + str.charCodeAt(i)) | 0;
  }
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let sig = '';
  let val = Math.abs(hash);
  for (let i = 0; i < 4; i++) {
    sig += chars[val % chars.length];
    val = Math.floor(val / chars.length) + (i * 7 + 3);
  }
  return sig;
}

export function openProPaywallModal(reason = '', showToast) {
  const daysLeft = store.getTrialDaysLeft();
  const isAlreadyPro = store.state.subscription?.plan === 'pro' && store.getProDaysLeft() > 0;
  const deviceCode = getDeviceCode();
  let selectedBilling = '12m';
  let extraStaffCount = 0;
  const basePrices = { '1m': 399, '3m': 990, '6m': 1790, '12m': 2990 };
  const monthsMap = { '1m': 1, '3m': 3, '6m': 6, '12m': 12 };
  const fmtPrice = (n) => `${n.toLocaleString('tr-TR')} ₺`;

  openModalWithHtml(`
    <div class="bg-[#1E293B] text-white -mx-4 -mt-1 px-5 pt-4 pb-5 rounded-b-3xl shadow-lg relative">
      <button id="close-modal-btn" class="absolute right-4 top-4 w-8 h-8 rounded-full bg-slate-700/80 text-slate-200 flex items-center justify-center font-bold">✕</button>
      <div class="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-amber-500/20 border border-amber-400/30 text-amber-300 text-[11px] font-extrabold uppercase tracking-wider">
        👑 BARVO PRO
      </div>
      <h2 class="text-[22px] font-extrabold leading-tight mt-2.5">Dükkânını Sesle Yönet,<br/>Hiç Randevu Kaçırma</h2>
      <p class="text-[12.5px] text-slate-300 mt-1.5">
        ${reason ? reason : isAlreadyPro ? `BARVO Pro üyeliğiniz aktif · Bitiş: ${store.state.subscription?.proExpiresAt || '-'} (${store.getProDaysLeft()} gün kaldı).` : daysLeft > 0 ? `7 günlük ücretsiz Pro denemenizde ${daysLeft} gün kaldı.` : 'Ücretsiz deneme süreniz doldu. Pro ile tüm sınırları kaldırın.'}
      </p>
    </div>

    <div class="space-y-2.5 mt-4">
      ${[
        ['🎙️', 'Sınırsız Sesli Asistan + "Usta" Modu', 'Ellerin doluyken dokunmadan komut ver'],
        ['💬', 'Otomatik WhatsApp Hatırlatmaları', '30 dk / 1 saat önce tek tıkla hazır mesaj'],
        ['🔒', 'Kasa PIN Kilidi & Detaylı Raporlar', 'Ortak cihazda ciro ve kasa gizliliği'],
        ['📖', 'Sınırsız Müşteri, Veresiye & Çırak', 'Sınır olmadan tüm müşterilerini takip et']
      ].map(([icon, title, sub]) => `
        <div class="bg-white rounded-2xl p-3 border border-stone-200/80 flex items-center gap-3">
          <div class="w-9 h-9 rounded-xl bg-amber-50 border border-amber-200/70 flex items-center justify-center text-lg shrink-0">${icon}</div>
          <div>
            <p class="text-[13px] font-extrabold text-slate-900">${title}</p>
            <p class="text-[11.5px] text-stone-500">${sub}</p>
          </div>
        </div>
      `).join('')}
    </div>

    <div class="mt-4">
      <p class="text-[11px] font-extrabold uppercase tracking-wider text-stone-500 mb-1.5">1. Paket Tipini Seçin</p>
      <div class="grid grid-cols-3 gap-2">
        <button type="button" data-staff="0" class="staff-tier-btn py-2.5 px-2 rounded-xl border-2 border-amber-500 bg-amber-50/70 text-center transition">
          <p class="text-[12px] font-extrabold text-slate-900">Patron</p>
          <p class="text-[10px] font-semibold text-stone-500">Tek hesap</p>
        </button>
        <button type="button" data-staff="1" class="staff-tier-btn py-2.5 px-2 rounded-xl border-2 border-stone-200 bg-white text-center transition">
          <p class="text-[12px] font-extrabold text-slate-900">+1 Personel</p>
          <p class="text-[10px] font-semibold text-amber-700">+100 ₺ / ay</p>
        </button>
        <button type="button" data-staff="2" class="staff-tier-btn py-2.5 px-2 rounded-xl border-2 border-stone-200 bg-white text-center transition">
          <p class="text-[12px] font-extrabold text-slate-900">+2 Personel</p>
          <p class="text-[10px] font-semibold text-amber-700">+200 ₺ / ay</p>
        </button>
      </div>
    </div>

    <div class="grid grid-cols-2 gap-2.5 mt-3">
      <button type="button" data-billing="1m" class="billing-plan-btn text-left bg-white border-2 border-stone-200 rounded-2xl p-3 transition">
        <p class="text-[11px] font-bold text-stone-400 uppercase">1 AYLIK</p>
        <p id="price-1m" class="text-[18px] font-extrabold text-slate-900 mt-0.5">399 ₺</p>
        <p class="text-[10.5px] font-medium text-stone-500">Başlangıç paketi</p>
      </button>
      <button type="button" data-billing="3m" class="billing-plan-btn text-left bg-white border-2 border-stone-200 rounded-2xl p-3 relative transition">
        <span class="absolute -top-2.5 right-2.5 px-2 py-0.5 rounded-full bg-stone-200 text-slate-800 text-[9.5px] font-extrabold">%17 AVANTAJ</span>
        <p class="text-[11px] font-bold text-stone-500 uppercase">3 AYLIK</p>
        <p id="price-3m" class="text-[18px] font-extrabold text-slate-900 mt-0.5">990 ₺</p>
        <p class="text-[10.5px] font-medium text-stone-500">Aylık 330 ₺</p>
      </button>
      <button type="button" data-billing="6m" class="billing-plan-btn text-left bg-white border-2 border-stone-200 rounded-2xl p-3 relative transition">
        <span class="absolute -top-2.5 right-2.5 px-2 py-0.5 rounded-full bg-stone-200 text-slate-800 text-[9.5px] font-extrabold">%25 AVANTAJ</span>
        <p class="text-[11px] font-bold text-stone-500 uppercase">6 AYLIK</p>
        <p id="price-6m" class="text-[18px] font-extrabold text-slate-900 mt-0.5">1.790 ₺</p>
        <p class="text-[10.5px] font-medium text-stone-500">Aylık 298 ₺</p>
      </button>
      <button type="button" data-billing="12m" class="billing-plan-btn text-left bg-amber-50/70 border-2 border-amber-500 rounded-2xl p-3 relative transition">
        <span class="absolute -top-2.5 right-2.5 px-2 py-0.5 rounded-full bg-amber-500 text-slate-950 text-[9.5px] font-extrabold">%38 AVANTAJ</span>
        <p class="text-[11px] font-bold text-amber-800 uppercase">12 AYLIK</p>
        <p id="price-12m" class="text-[18px] font-extrabold text-slate-900 mt-0.5">2.990 ₺</p>
        <p class="text-[10.5px] font-medium text-amber-800">Aylık 249 ₺</p>
      </button>
    </div>

    <div class="mt-4 space-y-2.5">
      ${!isAlreadyPro ? `
        ${!(/; wv\)/i.test(navigator.userAgent) || new URLSearchParams(location.search).get('play') === '1') ? `
          <a id="btn-wa-pro-code" href="https://wa.me/905447436835?text=${encodeURIComponent(`Merhaba, BARVO Pro (12 Aylık - 2.990 ₺) aktivasyon kodu almak istiyorum. Cihaz Kodum: ${deviceCode}`)}" target="_blank" rel="noopener" class="w-full bg-gradient-to-r from-[#C2410C] to-[#B45309] hover:opacity-95 text-white font-extrabold py-3.5 rounded-2xl shadow-lg shadow-orange-700/25 flex items-center justify-center gap-2 active:scale-95 transition">
            💬 WhatsApp ile Pro Kodu Al
          </a>
        ` : ''}
        <div class="bg-white border border-stone-200 rounded-2xl p-3 space-y-2">
          <div class="flex items-center justify-between">
            <label class="text-[11px] font-bold text-stone-500 uppercase">Cihaz Kodunuz</label>
            <span class="px-2.5 py-0.5 rounded-lg bg-[#1E293B] text-amber-400 text-[12px] font-extrabold tracking-widest">${deviceCode}</span>
          </div>
          <div class="flex gap-2">
            <input id="input-pro-code" type="text" placeholder="BARVO-${deviceCode}-XXXX" class="flex-1 bg-[#F4F3EF] border border-stone-200 rounded-xl px-3 py-2 text-[13px] font-bold uppercase focus:outline-none focus:border-brand-red" />
            <button id="btn-activate-pro" type="button" class="px-4 py-2 rounded-xl bg-[#1E293B] hover:bg-slate-800 text-white text-[12.5px] font-bold active:scale-95 transition">
              Onayla
            </button>
          </div>
        </div>
      ` : `
        <div class="w-full bg-emerald-600 text-white font-extrabold py-3 rounded-2xl text-center">
          ✅ BARVO Pro Aktif
        </div>
        ${store.state.subscription?.autoRenew !== false ? `
          <button id="btn-cancel-pro-renewal" type="button" class="w-full py-2.5 rounded-xl bg-stone-100 hover:bg-stone-200 text-stone-600 text-[12px] font-bold border border-stone-200 transition">
            Üyelik Yenilemesini İptal Et
          </button>
        ` : `
          <p class="text-[11.5px] font-semibold text-amber-800 bg-amber-50 border border-amber-200 rounded-xl p-2.5 text-center">
            Yenileme iptal edildi. Üyeliğiniz ${store.state.subscription?.proExpiresAt || '-'} tarihine kadar aktif kalacaktır.
          </p>
        `}
      `}
    </div>
  `);

  document.getElementById('close-modal-btn')?.addEventListener('click', closeModal);

  document.getElementById('detail-staff-select')?.addEventListener('change', (e) => {
    appt.staff = e.target.value;
    store.notify();
    showToast(`Personel "${appt.staff}" olarak güncellendi`, 'success');
  });


  const planNames = { '1m': '1 Aylık', '3m': '3 Aylık', '6m': '6 Aylık', '12m': '12 Aylık' };

  const refreshPaywallPrices = () => {
    const countEl = document.getElementById('paywall-staff-count');
    if (countEl) countEl.textContent = String(extraStaffCount);
    ['1m', '3m', '6m', '12m'].forEach(k => {
      const total = basePrices[k] + (extraStaffCount * 100 * monthsMap[k]);
      const el = document.getElementById(`price-${k}`);
      if (el) el.textContent = fmtPrice(total);
    });
    const waBtn = document.getElementById('btn-wa-pro-code');
    if (waBtn) {
      const total = basePrices[selectedBilling] + (extraStaffCount * 100 * monthsMap[selectedBilling]);
      const staffNote = extraStaffCount > 0 ? ` + ${extraStaffCount} Personel` : '';
      waBtn.href = `https://wa.me/905447436835?text=${encodeURIComponent(`Merhaba, BARVO Pro (${planNames[selectedBilling]}${staffNote} - ${fmtPrice(total)}) aktivasyon kodu almak istiyorum. Cihaz Kodum: ${deviceCode}`)}`;
    }
  };

  document.querySelectorAll('.staff-tier-btn').forEach(btn => {
    btn.addEventListener('click', () => {
      extraStaffCount = Number(btn.dataset.staff) || 0;
      document.querySelectorAll('.staff-tier-btn').forEach(b => {
        const active = Number(b.dataset.staff) === extraStaffCount;
        b.classList.toggle('border-amber-500', active);
        b.classList.toggle('bg-amber-50/70', active);
        b.classList.toggle('border-stone-200', !active);
        b.classList.toggle('bg-white', !active);
      });
      refreshPaywallPrices();
    });
  });

  document.querySelectorAll('.billing-plan-btn').forEach(btn => {
    btn.addEventListener('click', () => {
      selectedBilling = btn.dataset.billing;
      document.querySelectorAll('.billing-plan-btn').forEach(b => {
        const active = b.dataset.billing === selectedBilling;
        b.classList.toggle('border-amber-500', active);
        b.classList.toggle('bg-amber-50/70', active);
        b.classList.toggle('border-stone-200', !active);
        b.classList.toggle('bg-white', !active);
      });
      refreshPaywallPrices();
    });
  });

  document.getElementById('btn-activate-pro')?.addEventListener('click', () => {
    const code = (document.getElementById('input-pro-code')?.value || '').trim().toUpperCase();
    const expected = `BARVO-${deviceCode}-${computeProSignature(deviceCode)}`;
    if (code !== expected) {
      showToast('Bu kod bu cihaz için geçerli değil!', 'info');
      return;
    }
    const daysMap = { '1m': 30, '3m': 90, '6m': 180, '12m': 365 };
    store.state.subscription.maxStaff = extraStaffCount;
    store.setPlan('pro', daysMap[selectedBilling] || 365);
    showToast('👑 BARVO Pro aktif edildi!', 'success');
    closeModal();
  });

  document.getElementById('btn-cancel-pro-renewal')?.addEventListener('click', () => {
    store.cancelProRenewal();
    showToast(`Yenileme iptal edildi (${store.state.subscription?.proExpiresAt || ''} tarihine kadar aktif)`, 'info');
    openProPaywallModal('', showToast);
  });
}
