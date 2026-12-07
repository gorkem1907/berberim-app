import { store, formatTL } from '../store.js';

export function renderCirakView(container, callbacks) {
  const state = store.state;

  // Calculate revenue & hakediş per staff member
  const staffStats = state.staff.map(member => {
    const memberAppts = state.appointments.filter(
      a => a.staff.toLowerCase() === member.name.toLowerCase() && a.status === 'done'
    );
    const totalRevenue = memberAppts.reduce((s, a) => s + (Number(a.price) || 0), 0);
    const earned = Math.round((totalRevenue * (member.commissionRate || 0)) / 100);
    const advancesTotal = (member.advances || []).reduce((s, adv) => s + (Number(adv.amount) || 0), 0);
    const balance = earned - advancesTotal;

    return {
      ...member,
      apptCount: memberAppts.length,
      totalRevenue,
      earned,
      advancesTotal,
      balance
    };
  });

  container.innerHTML = `
    <div class="flex items-center justify-between">
      <div>
        <h2 class="text-[17px] font-extrabold text-slate-900">Personel & Çırak Takibi</h2>
        <p class="text-[12px] font-medium text-stone-500">Hakediş, prim ve avans bakiyeleri</p>
      </div>
    </div>

    <div class="space-y-3">
      ${staffStats.map(st => `
        <div class="bg-white rounded-2xl p-4 shadow-[0_1px_3px_rgba(0,0,0,0.04)] border border-stone-200/70 space-y-3">
          <div class="flex items-center justify-between">
            <div class="flex items-center gap-3">
              <div class="w-10 h-10 rounded-full bg-stone-100 border border-stone-200 flex items-center justify-center font-extrabold text-slate-700">
                ${st.name.charAt(0).toUpperCase()}
              </div>
              <div>
                <h3 class="text-[15.5px] font-extrabold text-slate-900">${st.name}</h3>
                <p class="text-[12px] font-medium text-stone-400">${st.role} · %${st.commissionRate} pay · ${st.apptCount} tıraş</p>
              </div>
            </div>
            <div class="text-right">
              <p class="text-[11px] font-bold text-stone-400 uppercase">ÖDENECEK</p>
              <p class="text-[17px] font-extrabold ${st.balance >= 0 ? 'text-emerald-600' : 'text-brand-red'}">${formatTL(st.balance)}</p>
            </div>
          </div>

          <div class="grid grid-cols-3 gap-2 bg-[#F7F6F3] rounded-xl p-2.5 text-center">
            <div>
              <p class="text-[10px] font-bold text-stone-400 uppercase">CİRO</p>
              <p class="text-[13px] font-bold text-slate-800 mt-0.5">${formatTL(st.totalRevenue)}</p>
            </div>
            <div>
              <p class="text-[10px] font-bold text-stone-400 uppercase">HAKEDİŞ</p>
              <p class="text-[13px] font-bold text-emerald-700 mt-0.5">${formatTL(st.earned)}</p>
            </div>
            <div>
              <p class="text-[10px] font-bold text-stone-400 uppercase">AVANSLAR</p>
              <p class="text-[13px] font-bold text-brand-red mt-0.5">${formatTL(st.advancesTotal)}</p>
            </div>
          </div>

          <div class="flex justify-end">
            <button data-staff="${st.name}" class="btn-give-advance px-3.5 py-2 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-[12px] font-bold active:scale-95 transition">
              + Avans Ver
            </button>
          </div>
        </div>
      `).join('')}
    </div>
  `;

  container.querySelectorAll('.btn-give-advance').forEach(btn => {
    btn.addEventListener('click', () => callbacks.openAdvanceModal(btn.dataset.staff));
  });
}
