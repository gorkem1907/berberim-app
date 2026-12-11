import { store, getTodayISO } from './store.js';

const NOTIFIED_KEY = 'berber_notified_appts_v2';

function getNotifiedSet() {
  try {
    const raw = localStorage.getItem(NOTIFIED_KEY);
    return new Set(raw ? JSON.parse(raw) : []);
  } catch {
    return new Set();
  }
}

function saveNotifiedSet(set) {
  try {
    localStorage.setItem(NOTIFIED_KEY, JSON.stringify(Array.from(set)));
  } catch {}
}

export function speakTurkish(text) {
  if (store.state.voiceFeedbackEnabled === false) return;
  if (!('speechSynthesis' in window)) return;
  try {
    window.speechSynthesis.cancel();
    const utter = new SpeechSynthesisUtterance(text);
    utter.lang = 'tr-TR';
    utter.pitch = 0.92;
    utter.rate = 0.98;
    const voices = window.speechSynthesis.getVoices() || [];
    const trVoices = voices.filter(v => (v.lang || '').toLowerCase().startsWith('tr'));
    const preferred = trVoices.find(v => /male|erkek|ahmet|mehmet|emre|tolga/i.test(v.name)) || trVoices[0];
    if (preferred) utter.voice = preferred;
    window.speechSynthesis.speak(utter);
  } catch {}
}

export function playNotificationChime() {
  try {
    const AudioCtx = window.AudioContext || window.webkitAudioContext;
    if (!AudioCtx) return;
    const ctx = new AudioCtx();
    const now = ctx.currentTime;

    [587.33, 880].forEach((freq, idx) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(freq, now + idx * 0.14);
      gain.gain.setValueAtTime(0.14, now + idx * 0.14);
      gain.gain.exponentialRampToValueAtTime(0.001, now + idx * 0.14 + 0.35);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(now + idx * 0.14);
      osc.stop(now + idx * 0.14 + 0.35);
    });
  } catch {}
}

export async function requestNotificationPermission() {
  if (!('Notification' in window)) {
    return 'unsupported';
  }
  if (Notification.permission === 'granted') {
    return 'granted';
  }
  try {
    return await Notification.requestPermission();
  } catch {
    return 'denied';
  }
}

export function buildWhatsAppReminderUrl(appt, leadLabel) {
  const cust = store.getCustomer(appt.customerName);
  const cleanPhone = (cust?.phone || '').replace(/\D/g, '');
  const waPhone = cleanPhone.startsWith('0') ? '90' + cleanPhone.slice(1) : cleanPhone;
  const shop = store.state.shopName || 'Berber Salonu';
  const tpl = store.state.reminderTemplate || "Merhaba {musteri}, {sure} sonra saat {saat}'te {salon} salonumuzda {hizmet} randevunuz olduğunu hatırlatmak isteriz. Görüşmek üzere!";
  const msg = tpl
    .replace(/\{musteri\}/gi, appt.customerName || '')
    .replace(/\{sure\}/gi, leadLabel || '')
    .replace(/\{saat\}/gi, appt.time || '')
    .replace(/\{salon\}/gi, shop)
    .replace(/\{hizmet\}/gi, appt.service || '');
  return `https://wa.me/${waPhone}?text=${encodeURIComponent(msg)}`;
}

export function showReminderPromptBanner({ appt, leadLabel, showToast }) {
  playNotificationChime();
  const waUrl = buildWhatsAppReminderUrl(appt, leadLabel);

  // Remove existing reminder banner if any
  document.getElementById('appt-reminder-banner')?.remove();

  const banner = document.createElement('div');
  banner.id = 'appt-reminder-banner';
  banner.className = 'fixed top-16 inset-x-0 mx-auto z-[65] w-[92%] max-w-[400px] bg-[#1E293B] text-white rounded-2xl p-3.5 shadow-2xl border border-slate-700 toast-enter';
  banner.innerHTML = `
    <div class="flex items-start justify-between gap-2">
      <div>
        <p class="text-[13px] font-extrabold text-orange-400">💈 ${leadLabel} sonra randevu var!</p>
        <p class="text-[12.5px] font-medium text-slate-200 mt-0.5">Saat ${appt.time} · ${appt.customerName} (${appt.service})</p>
        <p class="text-[11.5px] text-slate-400 mt-0.5">Hatırlatma mesajı atalım mı?</p>
      </div>
      <button id="btn-close-reminder-banner" class="w-7 h-7 rounded-full bg-slate-700 text-slate-300 text-xs font-bold flex items-center justify-center shrink-0">✕</button>
    </div>
    <div class="grid grid-cols-2 gap-2 mt-3">
      <button id="btn-dismiss-reminder" class="py-2 rounded-xl bg-slate-700 hover:bg-slate-600 text-slate-200 text-[12px] font-bold">Hayır</button>
      <a href="${waUrl}" target="_blank" rel="noopener" id="btn-accept-wa-reminder" class="py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-[12px] font-bold flex items-center justify-center gap-1">
        💬 Evet, WhatsApp At
      </a>
    </div>
  `;
  document.body.appendChild(banner);

  banner.querySelector('#btn-close-reminder-banner')?.addEventListener('click', () => banner.remove());
  banner.querySelector('#btn-dismiss-reminder')?.addEventListener('click', () => banner.remove());
  banner.querySelector('#btn-accept-wa-reminder')?.addEventListener('click', () => {
    setTimeout(() => banner.remove(), 300);
  });

  if ('Notification' in window && Notification.permission === 'granted') {
    try {
      const notif = new Notification(`💈 ${leadLabel} sonra randevu var!`, {
        body: `Saat ${appt.time} · ${appt.customerName} — Hatırlatma mesajı atalım mı?`,
        tag: 'berber-randevu-' + appt.id
      });
      notif.onclick = () => {
        window.focus();
      };
    } catch {}
  } else if (showToast) {
    // Banner already serves as primary visual prompt
  }
}

export function sendAppointmentNotification({ title, body, showToast }) {
  playNotificationChime();
  if (showToast) {
    showToast(`${title} — ${body}`, 'info');
  }
  if ('Notification' in window && Notification.permission === 'granted') {
    try {
      new Notification(title, { body, tag: 'berber-test-' + Date.now() });
    } catch {}
  }
}

export function syncAndroidAlarms() {
  if (!window.AndroidReminder || typeof window.AndroidReminder.scheduleAppointment !== 'function') return;

  const enabled = store.state.notificationsEnabled !== false;
  const leadMins = Number(store.state.reminderLeadMinutes) || 60;
  const leadLabel = leadMins >= 60 ? `${Math.round(leadMins / 60)} saat` : `${leadMins} dk`;
  const nowMs = Date.now();

  for (const appt of (store.state.appointments || [])) {
    if (!appt.date || !appt.time) continue;
    const [y, m, d] = appt.date.split('-').map(Number);
    const [hh, mm] = appt.time.split(':').map(Number);
    if ([y, m, d, hh, mm].some(isNaN)) continue;

    const apptDate = new Date(y, m - 1, d, hh, mm, 0);
    const triggerAt = apptDate.getTime() - (leadMins * 60000);

    if (!enabled || appt.status === 'done' || triggerAt <= nowMs) {
      try { window.AndroidReminder.cancelAppointment(appt.id); } catch {}
    } else {
      const title = `💈 ${leadLabel} sonra randevu var!`;
      const body = `Saat ${appt.time} · ${appt.customerName} — Hatırlatma mesajı atalım mı?`;
      const waUrl = buildWhatsAppReminderUrl(appt, leadLabel);
      try {
        window.AndroidReminder.scheduleAppointment(appt.id, title, body, triggerAt, waUrl);
      } catch {}
    }
  }

  // Also schedule Note reminders
  for (const note of (store.state.notes || [])) {
    if (!note.reminderDate || !note.reminderTime) continue;
    const [y, m, d] = note.reminderDate.split('-').map(Number);
    const [hh, mm] = note.reminderTime.split(':').map(Number);
    if ([y, m, d, hh, mm].some(isNaN)) continue;

    const triggerAt = new Date(y, m - 1, d, hh, mm, 0).getTime();
    if (!enabled || triggerAt <= nowMs) {
      try { window.AndroidReminder.cancelAppointment('note_' + note.id); } catch {}
    } else {
      try {
        window.AndroidReminder.scheduleAppointment('note_' + note.id, '📝 Not Hatırlatması', note.text, triggerAt, '');
      } catch {}
    }
  }
}

export function checkUpcomingAppointments(showToast) {
  syncAndroidAlarms();

  if (store.state.notificationsEnabled === false) return;

  const leadMins = Number(store.state.reminderLeadMinutes) || 60;
  const leadLabel = leadMins >= 60 ? `${Math.round(leadMins / 60)} saat` : `${leadMins} dk`;
  const today = getTodayISO(0);
  const now = new Date();
  const notified = getNotifiedSet();
  let updated = false;

  const todayAppts = (store.state.appointments || []).filter(a => a.date === today && a.status !== 'done');

  for (const appt of todayAppts) {
    const key = `${appt.id}_${appt.date}_${appt.time}_${leadMins}`;
    if (notified.has(key)) continue;

    const [hh, mm] = (appt.time || '').split(':').map(Number);
    if (isNaN(hh) || isNaN(mm)) continue;

    const apptDate = new Date(now.getFullYear(), now.getMonth(), now.getDate(), hh, mm, 0);
    const diffMinutes = (apptDate.getTime() - now.getTime()) / 60000;

    if (diffMinutes > 0 && diffMinutes <= leadMins) {
      const exactLabel = diffMinutes >= 45 ? '1 saat' : `${Math.ceil(diffMinutes)} dk`;
      showReminderPromptBanner({ appt, leadLabel: exactLabel, showToast });
      notified.add(key);
      updated = true;
    }
  }

  // Check Note reminders due now (within -2 to +1 min window)
  for (const note of (store.state.notes || [])) {
    if (!note.reminderDate || !note.reminderTime) continue;
    const key = `note_${note.id}_${note.reminderDate}_${note.reminderTime}`;
    if (notified.has(key)) continue;

    const [y, m, d] = note.reminderDate.split('-').map(Number);
    const [hh, mm] = note.reminderTime.split(':').map(Number);
    if ([y, m, d, hh, mm].some(isNaN)) continue;

    const targetMs = new Date(y, m - 1, d, hh, mm, 0).getTime();
    const diffMins = (targetMs - now.getTime()) / 60000;
    if (diffMins <= 0 && diffMins >= -5) {
      sendAppointmentNotification({
        title: '📝 Not Hatırlatması',
        body: note.text,
        showToast
      });
      notified.add(key);
      updated = true;
    }
  }

  if (updated) {
    saveNotifiedSet(notified);
  }
}

export const APP_VERSION = '1.1.0';
const VERSION_CHECK_URL = 'https://raw.githubusercontent.com/gorkem1907/berberim-app/main/version.json';

export async function checkAppUpdate(showToast, manual = false) {
  const url = `${VERSION_CHECK_URL}?t=${Date.now()}`;

  const handleData = (data) => {
    if (data && data.announcement && data.announcement.id && data.announcement.message) {
      const seenKey = 'barvo_seen_announcement_' + data.announcement.id;
      if (!localStorage.getItem(seenKey)) {
        showAnnouncementBanner(data.announcement, seenKey);
      }
    }
    if (data && data.version && data.version !== APP_VERSION) {
      showUpdateBanner(data);
      return true;
    } else if (manual && showToast) {
      showToast(`Uygulamanız güncel (v${APP_VERSION})`, 'success');
    }
    return false;
  };

  if (window.AndroidNetwork && typeof window.AndroidNetwork.fetchJson === 'function') {
    return new Promise((resolve) => {
      window.onBarvoVersionResult = (jsonStr, err) => {
        if (err || !jsonStr) {
          if (manual && showToast) {
            showToast('Güncelleme kontrol edilemedi (internet bağlantısını kontrol edin)', 'info');
          }
          resolve(false);
          return;
        }
        try {
          resolve(handleData(JSON.parse(jsonStr)));
        } catch {
          resolve(false);
        }
      };
      window.AndroidNetwork.fetchJson(url, 'onBarvoVersionResult');
    });
  }

  try {
    const res = await fetch(url, { cache: 'no-store' });
    if (!res.ok) throw new Error('fetch_failed');
    const data = await res.json();
    return handleData(data);
  } catch {
    if (manual && showToast) {
      showToast('Güncelleme kontrol edilemedi (internet bağlantısını kontrol edin)', 'info');
    }
  }
  return false;
}

function showAnnouncementBanner(ann, seenKey) {
  document.getElementById('app-announcement-banner')?.remove();
  const banner = document.createElement('div');
  banner.id = 'app-announcement-banner';
  banner.className = 'fixed top-16 inset-x-0 mx-auto z-[64] w-[92%] max-w-[400px] bg-[#1E293B] text-white rounded-2xl p-3.5 shadow-2xl border border-slate-700 toast-enter';
  banner.innerHTML = `
    <div class="flex items-start justify-between gap-2">
      <div>
        <p class="text-[13px] font-extrabold text-orange-400">${ann.title || '📢 Duyuru'}</p>
        <p class="text-[12.5px] text-slate-200 mt-0.5">${ann.message}</p>
      </div>
      <button id="btn-close-ann" class="w-7 h-7 rounded-full bg-slate-700 text-slate-300 text-xs font-bold flex items-center justify-center shrink-0">✕</button>
    </div>
    ${ann.url ? `
      <div class="mt-2.5">
        <a href="${ann.url}" target="_blank" rel="noopener" class="w-full py-2 rounded-xl bg-brand-red hover:bg-brand-redDark text-white text-[12px] font-bold flex items-center justify-center">İncele</a>
      </div>
    ` : ''}
  `;
  document.body.appendChild(banner);
  banner.querySelector('#btn-close-ann')?.addEventListener('click', () => {
    try { localStorage.setItem(seenKey, '1'); } catch {}
    banner.remove();
  });
}

function showUpdateBanner(data) {
  document.getElementById('app-update-banner')?.remove();
  const banner = document.createElement('div');
  banner.id = 'app-update-banner';
  banner.className = 'fixed bottom-24 inset-x-0 mx-auto z-[65] w-[92%] max-w-[400px] bg-[#1E293B] text-white rounded-2xl p-3.5 shadow-2xl border border-slate-700 toast-enter';
  banner.innerHTML = `
    <div class="flex items-start justify-between gap-2">
      <div>
        <p class="text-[13px] font-extrabold text-orange-400">🚀 Yeni Güncelleme Mevcut (v${data.version})</p>
        <p class="text-[12px] text-slate-300 mt-0.5">${data.notes || 'Yeni özellikler ve iyileştirmeler hazır.'}</p>
      </div>
      <button id="btn-close-update-banner" class="w-7 h-7 rounded-full bg-slate-700 text-slate-300 text-xs font-bold flex items-center justify-center shrink-0">✕</button>
    </div>
    <div class="grid grid-cols-2 gap-2 mt-3">
      <button id="btn-later-update" class="py-2 rounded-xl bg-slate-700 hover:bg-slate-600 text-slate-200 text-[12px] font-bold">Sonra</button>
      <a href="${data.apkUrl || 'https://github.com/gorkem1907/berberim-app'}" target="_blank" rel="noopener" class="py-2 rounded-xl bg-brand-red hover:bg-brand-redDark text-white text-[12px] font-bold flex items-center justify-center gap-1">
        ⬇️ Güncelle
      </a>
    </div>
  `;
  document.body.appendChild(banner);
  banner.querySelector('#btn-close-update-banner')?.addEventListener('click', () => banner.remove());
  banner.querySelector('#btn-later-update')?.addEventListener('click', () => banner.remove());
}

export function startNotificationScheduler(showToast) {
  checkUpcomingAppointments(showToast);
  return setInterval(() => checkUpcomingAppointments(showToast), 20000);
}
