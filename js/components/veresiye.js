import { store, formatTL } from '../store.js';
import { openReminderMessageModal } from './modals.js';

export function renderVeresiyeView(container, callbacks) {
  const debtors = store.getAllDebtors();
  const totalReceivable = debtors.reduce((s, d) => s + d.totalDebt, 0);

  container.innerHTML = `
    <!-- Total Receivable Card -->
    <div class="bg-white rounded-2xl p-5 shadow-[0_1px_3px_rgba(0,0,0,0.04)] border border-stone-200/70 flex items-center justify-between">
      <div>
        <p class="text-[11px] font-bold tracking-[0.09em] text-stone-400 uppercase">TOPLAM ALACAK</p>
        <p class="text-[30px] font-extrabold text-amber-600 leading-tight mt-0.5">${formatTL(totalReceivable)}</p>
        <p class="text-[12px] font-medium text-stone-500 mt-0.5">${debtors.length} müşteride veresiye var</p>
      </div>
      <button id="btn-add-veresiye" class="bg-amber-500 hover:bg-amber-600 text-white text-[13px] font-bold px-3.5 py-2.5 rounded-xl shadow-sm active:scale-95 transition">
        + Veresiye Yaz
      </button>
    </div>

    <!-- Debtors List -->
    <div class="space-y-2.5">
      ${debtors.length === 0 ? `
        <div class="bg-white rounded-2xl p-8 text-center border border-stone-200/70">
          <p class="text-emerald-600 font-bold text-sm">Harika! Hiç veresiye borcu olan müşteri yok.</p>
        </div>
      ` : debtors.map(d => {
        const cleanPhone = (d.phone || '').replace(/\D/g, '');
        const waPhone = cleanPhone.startsWith('0') ? '90' + cleanPhone.slice(1) : cleanPhone;
        const waText = encodeURIComponent(`Merhaba ${d.name}, ${store.state.shopName} salonumuzdaki ${formatTL(d.totalDebt)} tutarındaki bakiyenizi hatırlatmak isteriz. İyi günler dileriz.`);

        return `
          <div class="bg-white rounded-2xl p-4 shadow-[0_1px_3px_rgba(0,0,0,0.04)] border border-stone-200/70 space-y-3">
            <div class="flex items-start justify-between">
              <div>
                <h3 class="text-[15.5px] font-extrabold text-slate-900">${d.name}</h3>
                <p class="text-[12px] font-medium text-stone-400 mt-0.5">
                  ${d.oldDebt > 0 ? `Eski bakiye: ${formatTL(d.oldDebt)}` : ''}
                  ${d.oldDebt > 0 && d.veresiyeItems.length > 0 ? ' · ' : ''}
                  ${d.veresiyeItems.length > 0 ? `${d.veresiyeItems.length} yeni işlem` : ''}
                </p>
              </div>
              <span class="px-2.5 py-1 rounded-xl bg-amber-50 text-amber-700 font-extrabold text-[15px]">${formatTL(d.totalDebt)}</span>
            </div>

            <div class="grid grid-cols-3 gap-2 pt-1">
              <a href="tel:${cleanPhone}" class="py-2 rounded-xl border border-stone-200 bg-stone-50 text-slate-700 text-[12px] font-bold flex items-center justify-center gap-1 hover:bg-stone-100">
                📞 Ara
              </a>
              <button type="button" data-remind-name="${d.name}" data-remind-phone="${d.phone || ''}" class="btn-veresiye-hatirlat py-2 rounded-xl border border-emerald-200 bg-emerald-50 text-emerald-700 text-[12px] font-bold flex items-center justify-center gap-1 hover:bg-emerald-100 active:scale-95 transition">
                💬 Hatırlat
              </button>
              <button data-collect-name="${d.name}" data-collect-amount="${d.totalDebt}" class="btn-collect-debt py-2 rounded-xl bg-slate-900 text-white text-[12px] font-bold hover:bg-slate-800 active:scale-95 transition">
                Tahsil Et
              </button>
            </div>
          </div>
        `;
      }).join('')}
    </div>
  `;

  container.querySelector('#btn-add-veresiye')?.addEventListener('click', () => callbacks.openVeresiyeModal());

  container.querySelectorAll('.btn-veresiye-hatirlat').forEach(btn => {
    btn.addEventListener('click', () => {
      openReminderMessageModal({
        name: btn.dataset.remindName,
        phone: btn.dataset.remindPhone
      });
    });
  });

  container.querySelectorAll('.btn-collect-debt').forEach(btn => {
    btn.addEventListener('click', () => {
      const name = btn.dataset.collectName;
      const amt = Number(btn.dataset.collectAmount);
      store.collectCustomerDebt(name, amt, 'nakit');
      callbacks.showToast(`${name} müşterisinden ${formatTL(amt)} tahsil edildi`, 'success');
    });
  });
}
