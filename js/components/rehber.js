import { store, formatTL } from '../store.js';
import { openReminderMessageModal } from './modals.js';

let searchQuery = '';
let filterMode = 'all'; // 'all' | 'debtors'

export function renderRehberView(container, callbacks) {
  const customers = store.state.customers || [];

  const enriched = customers.map(c => {
    const debt = store.getCustomerTotalDebt(c.name);
    const appts = store.state.appointments
      .filter(a => a.customerName.toLowerCase() === c.name.toLowerCase())
      .sort((a, b) => (b.date + b.time).localeCompare(a.date + a.time));
    const lastAppt = appts[0] || null;
    return {
      ...c,
      debt,
      apptCount: appts.length,
      lastAppt
    };
  }).sort((a, b) => b.debt - a.debt || a.name.localeCompare(b.name, 'tr'));

  const totalDebtors = enriched.filter(c => c.debt > 0).length;
  const totalDebtAmount = enriched.reduce((s, c) => s + c.debt, 0);

  const renderList = () => {
    const q = searchQuery.trim().toLocaleLowerCase('tr-TR');
    const filtered = enriched.filter(c => {
      if (filterMode === 'debtors' && c.debt <= 0) return false;
      if (!q) return true;
      return c.name.toLocaleLowerCase('tr-TR').includes(q) ||
             (c.phone || '').replace(/\s+/g, '').includes(q.replace(/\s+/g, ''));
    });

    const listEl = container.querySelector('#rehber-list');
    if (!listEl) return;

    if (filtered.length === 0) {
      listEl.innerHTML = `
        <div class="bg-white rounded-2xl p-8 text-center border border-stone-200/70">
          <p class="text-stone-500 text-sm font-semibold">Müşteri bulunamadı.</p>
          <p class="text-stone-400 text-xs mt-1">Aramayı değiştirin veya yeni kişi ekleyin.</p>
        </div>
      `;
      return;
    }

    listEl.innerHTML = filtered.map(c => {
      const cleanPhone = (c.phone || '').replace(/\D/g, '');
      const hasDebt = c.debt > 0;
      const lastInfo = c.lastAppt
        ? `${c.apptCount} işlem · Son: ${c.lastAppt.service} (${c.lastAppt.time})`
        : 'Henüz işlem yok';

      return `
        <div class="bg-white rounded-2xl p-4 shadow-[0_1px_3px_rgba(0,0,0,0.04)] border border-stone-200/70 space-y-2.5">
          <div class="flex items-start justify-between gap-2">
            <div class="flex items-center gap-3 min-w-0">
              <div class="w-10 h-10 rounded-full ${hasDebt ? 'bg-amber-100 text-amber-800 border-amber-200' : 'bg-stone-100 text-slate-700 border-stone-200'} border flex items-center justify-center font-extrabold shrink-0">
                ${c.name.charAt(0).toLocaleUpperCase('tr-TR')}
              </div>
              <div class="min-w-0">
                <h3 class="text-[15px] font-extrabold text-slate-900 truncate">${c.name}</h3>
                <p class="text-[12px] font-semibold text-stone-500">${c.phone || 'Numara eklenmemiş'}</p>
              </div>
            </div>
            ${hasDebt
              ? `<span class="px-2.5 py-1 rounded-xl bg-amber-100 text-amber-800 font-extrabold text-[13px] shrink-0">Borç: ${formatTL(c.debt)}</span>`
              : `<span class="px-2.5 py-1 rounded-xl bg-emerald-50 text-emerald-700 font-bold text-[11.5px] shrink-0">Borcu yok</span>`
            }
          </div>

          <p class="text-[11.5px] font-medium text-stone-400">${lastInfo}</p>

          <div class="grid grid-cols-4 gap-1.5 pt-0.5">
            <a href="tel:${cleanPhone}" class="py-2 rounded-xl border border-stone-200 bg-stone-50 text-slate-700 text-[12px] font-bold flex items-center justify-center gap-1 hover:bg-stone-100">
              📞 Ara
            </a>
            <button type="button" data-msg-name="${c.name}" data-msg-phone="${c.phone || ''}" class="btn-rehber-msg py-2 rounded-xl border border-emerald-200 bg-emerald-50 text-emerald-700 text-[12px] font-bold flex items-center justify-center gap-1 hover:bg-emerald-100 active:scale-95 transition">
              💬 Mesaj
            </button>
            <button type="button" data-edit-name="${c.name}" class="btn-rehber-edit py-2 rounded-xl bg-slate-900 text-white text-[12px] font-bold hover:bg-slate-800 active:scale-95 transition">
              ✏️ Düzenle
            </button>
            <button type="button" data-delete-name="${c.name}" class="btn-rehber-delete py-2 rounded-xl bg-red-50 border border-red-200 text-brand-red text-[12px] font-bold hover:bg-red-100 active:scale-95 transition">
              🗑️ Sil
            </button>
          </div>
        </div>
      `;
    }).join('');

    listEl.querySelectorAll('.btn-rehber-msg').forEach(btn => {
      btn.addEventListener('click', () => {
        openReminderMessageModal({
          name: btn.dataset.msgName,
          phone: btn.dataset.msgPhone
        });
      });
    });

    listEl.querySelectorAll('.btn-rehber-edit').forEach(btn => {
      btn.addEventListener('click', () => {
        callbacks.openCustomerEditModal(btn.dataset.editName);
      });
    });

    listEl.querySelectorAll('.btn-rehber-delete').forEach(btn => {
      btn.addEventListener('click', () => {
        const name = btn.dataset.deleteName;
        store.deleteCustomer(name);
        callbacks.showToast(`${name} rehberden silindi`, 'info');
      });
    });
  };

  container.innerHTML = `
    <!-- Header & + Kişi Ekle -->
    <div class="flex items-center justify-between">
      <div>
        <h2 class="text-[18px] font-extrabold text-slate-900">Müşteri Rehberi</h2>
        <p class="text-[12px] font-medium text-stone-500">${enriched.length} kişi · ${totalDebtors} borçlu (${formatTL(totalDebtAmount)})</p>
      </div>
      <button id="btn-add-customer" class="bg-brand-red hover:bg-brand-redDark text-white text-[13px] font-bold px-3.5 py-2 rounded-xl shadow-sm active:scale-95 transition">
        + Kişi Ekle
      </button>
    </div>

    <!-- Search & Filter Pills -->
    <div class="space-y-2">
      <input id="rehber-search" type="search" value="${searchQuery}" placeholder="🔍 İsim veya telefon ara..." class="w-full bg-white border border-stone-200 rounded-2xl px-4 py-2.5 text-[14px] font-semibold text-slate-900 focus:outline-none focus:border-brand-navy shadow-xs" />

      <div class="grid grid-cols-2 gap-1.5 bg-[#EDEBE6] p-1 rounded-2xl">
        <button data-filter="all" class="rehber-filter-btn py-1.5 rounded-xl text-[12.5px] font-bold transition ${filterMode === 'all' ? 'bg-white text-slate-900 shadow-sm' : 'text-stone-500'}">
          Tümü (${enriched.length})
        </button>
        <button data-filter="debtors" class="rehber-filter-btn py-1.5 rounded-xl text-[12.5px] font-bold transition ${filterMode === 'debtors' ? 'bg-white text-amber-800 shadow-sm' : 'text-stone-500'}">
          Borcu Olanlar (${totalDebtors})
        </button>
      </div>
    </div>

    <!-- Customer List -->
    <div id="rehber-list" class="space-y-2.5"></div>
  `;

  renderList();

  container.querySelector('#rehber-search')?.addEventListener('input', (e) => {
    searchQuery = e.target.value;
    renderList();
  });

  container.querySelectorAll('.rehber-filter-btn').forEach(btn => {
    btn.addEventListener('click', () => {
      filterMode = btn.dataset.filter;
      renderRehberView(container, callbacks);
    });
  });

  container.querySelector('#btn-add-customer')?.addEventListener('click', () => {
    callbacks.openCustomerEditModal('');
  });
}
