import { store, formatTL, getTodayISO, formatDateHeader } from '../store.js';

let kasaDayOffset = 0;
let kasaUnlocked = false;

export function lockKasa() {
  kasaUnlocked = false;
}

export function renderKasaView(container, callbacks) {
  const state = store.state;
  const pin = state.kasaPin || '';

  if (pin && !kasaUnlocked) {
    container.innerHTML = `
      <div class="bg-white rounded-3xl p-6 shadow-sm border border-stone-200/80 text-center space-y-4 mt-4">
        <div class="w-12 h-12 rounded-2xl bg-[#1E293B] text-white flex items-center justify-center mx-auto text-xl">🔒</div>
        <div>
          <h2 class="text-[18px] font-extrabold text-slate-900">Kasa Korumalı</h2>
          <p class="text-[12.5px] text-stone-500 mt-0.5">Kasa ve ciro bilgilerini görmek için Usta PIN kodunu girin</p>
        </div>
        <form id="form-kasa-pin" class="space-y-3 max-w-[220px] mx-auto">
          <input id="input-kasa-pin" type="password" inputmode="numeric" maxlength="6" placeholder="••••" class="w-full text-center tracking-[0.4em] text-[22px] font-extrabold bg-[#F4F3EF] border border-stone-200 rounded-2xl py-3 focus:outline-none focus:border-brand-red" />
          <button type="submit" class="w-full bg-[#1E293B] hover:bg-slate-800 text-white font-bold py-2.5 rounded-xl text-[14px] active:scale-95 transition">Kasayı Aç</button>
        </form>
      </div>
    `;
    container.querySelector('#input-kasa-pin')?.focus();
    container.querySelector('#form-kasa-pin')?.addEventListener('submit', (e) => {
      e.preventDefault();
      const val = container.querySelector('#input-kasa-pin')?.value || '';
      if (val === pin) {
        kasaUnlocked = true;
        renderKasaView(container, callbacks);
      } else {
        callbacks.showToast('Hatalı PIN kodu', 'info');
      }
    });
    return;
  }

  const period = state.kasaPeriod || 'gun';
  const refDate = getTodayISO(kasaDayOffset);

  // Filter transactions by period
  const filteredTx = state.transactions.filter(t => {
    if (period === 'gun') return t.date === refDate;
    if (period === 'hafta') {
      const diff = (new Date(refDate) - new Date(t.date)) / (1000 * 60 * 60 * 24);
      return diff >= 0 && diff <= 7;
    }
    return t.date.slice(0, 7) === refDate.slice(0, 7);
  });

  const totalIn = filteredTx.filter(t => t.type === 'in').reduce((s, t) => s + t.amount, 0);
  const totalOut = filteredTx.filter(t => t.type === 'out').reduce((s, t) => s + t.amount, 0);
  const net = totalIn - totalOut;

  const cashIn = filteredTx.filter(t => t.type === 'in' && t.method === 'nakit').reduce((s, t) => s + t.amount, 0);
  const cardIn = filteredTx.filter(t => t.type === 'in' && t.method === 'kart').reduce((s, t) => s + t.amount, 0);

  const veresiyePeriod = state.appointments
    .filter(a => a.paymentMethod === 'veresiye' && (period === 'gun' ? a.date === refDate : true))
    .reduce((s, a) => s + a.price, 0);

  const periodLabel = period === 'gun'
    ? (kasaDayOffset === 0 ? 'Bugün' : kasaDayOffset === -1 ? 'Dün' : kasaDayOffset === 1 ? 'Yarın' : formatDateHeader(refDate))
    : period === 'hafta' ? 'Bu Hafta' : 'Bu Ay';

  container.innerHTML = `
    <!-- Period Segmented Control (Gün / Hafta / Ay) -->
    <div class="bg-[#EDEBE6] p-1 rounded-2xl grid grid-cols-3 gap-1">
      ${[
        { id: 'gun', label: 'Gün' },
        { id: 'hafta', label: 'Hafta' },
        { id: 'ay', label: 'Ay' }
      ].map(tab => `
        <button data-period="${tab.id}" class="kasa-period-btn py-2 rounded-xl text-[13px] font-bold transition ${
          period === tab.id ? 'bg-white text-slate-900 shadow-sm' : 'text-stone-500 hover:text-slate-700'
        }">${tab.label}</button>
      `).join('')}
    </div>

    <!-- Date Navigator -->
    <div class="flex items-center justify-between px-1">
      <button id="kasa-prev-btn" class="w-8 h-8 rounded-full bg-white border border-stone-200/80 flex items-center justify-center text-stone-500 hover:text-slate-900 active:scale-95 transition">
        <svg class="w-4 h-4" fill="none" stroke="currentColor" stroke-width="2" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" d="M15 19l-7-7 7-7"/></svg>
      </button>
      <span class="text-[14px] font-bold text-slate-900">${periodLabel}</span>
      <button id="kasa-next-btn" class="w-8 h-8 rounded-full bg-white border border-stone-200/80 flex items-center justify-center text-stone-500 hover:text-slate-900 active:scale-95 transition">
        <svg class="w-4 h-4" fill="none" stroke="currentColor" stroke-width="2" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" d="M9 5l7 7-7 7"/></svg>
      </button>
    </div>

    <!-- Net Kasa Main Card -->
    <div class="bg-[#1E293B] text-white rounded-3xl p-5 text-center shadow-md">
      <p class="text-[11px] font-bold tracking-[0.1em] text-slate-400 uppercase">NET KASA</p>
      <p class="text-[36px] font-extrabold ${net >= 0 ? 'text-emerald-400' : 'text-orange-400'} leading-tight mt-1">${formatTL(net)}</p>
      <p class="text-[12.5px] font-medium text-slate-300 mt-1">${formatTL(totalIn)} girdi · ${formatTL(totalOut)} çıktı</p>
    </div>

    <!-- Giren / Çıkan Cards -->
    <div class="grid grid-cols-2 gap-2.5">
      <div class="bg-white rounded-2xl p-3.5 shadow-[0_1px_3px_rgba(0,0,0,0.04)] border border-stone-200/70">
        <p class="text-[11px] font-bold tracking-[0.09em] text-stone-400 uppercase">GİREN</p>
        <p class="text-[22px] font-extrabold text-emerald-600 leading-tight mt-0.5">${formatTL(totalIn)}</p>
        <p class="text-[11px] font-medium text-stone-500 mt-1">Nakit ${formatTL(cashIn)} · Kart ${formatTL(cardIn)}</p>
      </div>
      <div class="bg-white rounded-2xl p-3.5 shadow-[0_1px_3px_rgba(0,0,0,0.04)] border border-stone-200/70">
        <p class="text-[11px] font-bold tracking-[0.09em] text-stone-400 uppercase">ÇIKAN</p>
        <p class="text-[22px] font-extrabold text-brand-red leading-tight mt-0.5">${formatTL(totalOut)}</p>
        <p class="text-[11px] font-medium text-stone-500 mt-1">Avans & Giderler</p>
      </div>
    </div>

    <!-- Veresiye Yazılan Notice Box -->
    <div class="bg-white rounded-2xl px-4 py-3.5 shadow-[0_1px_3px_rgba(0,0,0,0.04)] border border-stone-200/70 flex items-center justify-between">
      <div>
        <p class="text-[11px] font-bold tracking-[0.09em] text-stone-500 uppercase">VERESİYE YAZILAN</p>
        <p class="text-[11.5px] font-medium text-stone-400 mt-0.5">kasaya girmedi, ödeyince girer</p>
      </div>
      <p class="text-[18px] font-extrabold text-amber-600">${formatTL(veresiyePeriod)}</p>
    </div>

    <!-- + Para Girdi / - Para Çıktı Action Buttons -->
    <div class="grid grid-cols-2 gap-2.5">
      <button id="btn-money-in" class="bg-emerald-700 hover:bg-emerald-800 text-white font-bold text-[14px] py-3 rounded-2xl shadow-sm flex items-center justify-center gap-1.5 active:scale-95 transition">
        <span class="text-lg leading-none">+</span> Para girdi
      </button>
      <button id="btn-money-out" class="bg-brand-red hover:bg-brand-redDark text-white font-bold text-[14px] py-3 rounded-2xl shadow-sm flex items-center justify-center gap-1.5 active:scale-95 transition">
        <span class="text-lg leading-none">−</span> Para çıktı
      </button>
    </div>

    <!-- Hareketler List -->
    <div class="pt-1">
      <div class="flex items-center justify-between mb-2">
        <h3 class="text-[15px] font-extrabold text-slate-900">Hareketler</h3>
        <span class="text-[12px] font-medium text-stone-400">${filteredTx.length} kayıt</span>
      </div>
      <div class="space-y-2">
        ${filteredTx.map(tx => {
          const isIn = tx.type === 'in';
          const iconBg = isIn ? 'bg-emerald-50 text-emerald-600' : 'bg-red-50 text-brand-red';
          const amountColor = isIn ? 'text-emerald-600' : 'text-brand-red';
          const sign = isIn ? '+' : '−';
          return `
            <div class="bg-white rounded-2xl p-3.5 shadow-[0_1px_3px_rgba(0,0,0,0.04)] border border-stone-200/70 flex items-center justify-between">
              <div class="flex items-center gap-3 min-w-0">
                <div class="w-9 h-9 rounded-xl ${iconBg} flex items-center justify-center shrink-0">
                  <svg class="w-5 h-5" fill="none" stroke="currentColor" stroke-width="2" viewBox="0 0 24 24">
                    ${isIn
                      ? '<rect x="2" y="6" width="20" height="12" rx="2"/><path d="M2 10h20"/>'
                      : '<path stroke-linecap="round" stroke-linejoin="round" d="M17 16l4-4m0 0l-4-4m4 4H7m6 4v1a3 3 0 01-3 3H6a3 3 0 01-3-3V7a3 3 0 013-3h4a3 3 0 013 3v1"/>'}
                  </svg>
                </div>
                <div class="min-w-0">
                  <p class="text-[14px] font-bold text-slate-900 truncate">${tx.title}</p>
                  <p class="text-[11.5px] font-medium text-stone-400 truncate">${tx.time} · ${tx.subtitle}</p>
                </div>
              </div>
              <p class="text-[14.5px] font-extrabold ${amountColor} shrink-0 ml-2">${sign}${formatTL(tx.amount)}</p>
            </div>
          `;
        }).join('')}
      </div>
    </div>
  `;

  container.querySelectorAll('.kasa-period-btn').forEach(btn => {
    btn.addEventListener('click', () => {
      kasaDayOffset = 0;
      store.setKasaPeriod(btn.dataset.period);
    });
  });

  container.querySelector('#kasa-prev-btn')?.addEventListener('click', () => {
    kasaDayOffset -= (period === 'hafta' ? 7 : period === 'ay' ? 30 : 1);
    renderKasaView(container, callbacks);
  });

  container.querySelector('#kasa-next-btn')?.addEventListener('click', () => {
    kasaDayOffset += (period === 'hafta' ? 7 : period === 'ay' ? 30 : 1);
    renderKasaView(container, callbacks);
  });

  container.querySelector('#btn-money-in')?.addEventListener('click', () => callbacks.openTransactionModal('in'));
  container.querySelector('#btn-money-out')?.addEventListener('click', () => callbacks.openTransactionModal('out'));
}
