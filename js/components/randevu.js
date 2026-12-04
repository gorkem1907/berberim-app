import { store, formatTL, getTodayISO, getDayShort } from '../store.js';

export function renderRandevuView(container, callbacks) {
  const state = store.state;
  const selectedDate = state.selectedDate;
  const today = getTodayISO(0);

  // Filter appointments for selected date and sort by time
  const dayAppts = state.appointments
    .filter(a => a.date === selectedDate)
    .sort((a, b) => a.time.localeCompare(b.time));

  const doneCount = dayAppts.filter(a => a.status === 'done').length;
  const pendingCount = dayAppts.length - doneCount;

  const cashAndCardSum = dayAppts
    .filter(a => a.paymentMethod === 'nakit' || a.paymentMethod === 'kart')
    .reduce((sum, a) => sum + (Number(a.price) || 0), 0);

  const veresiyeSum = dayAppts
    .filter(a => a.paymentMethod === 'veresiye')
    .reduce((sum, a) => sum + (Number(a.price) || 0), 0);

  // Build 6-day calendar strip (-3 to +2 days around today)
  const daysStrip = [];
  for (let offset = -3; offset <= 2; offset++) {
    const iso = getTodayISO(offset);
    const dNum = Number(iso.split('-')[2]);
    const label = iso === today ? 'Bugün' : getDayShort(iso);
    const count = state.appointments.filter(a => a.date === iso).length;
    daysStrip.push({ iso, dNum, label, count, isSelected: iso === selectedDate });
  }

  const selectedLabel = selectedDate === today
    ? 'Bugün'
    : selectedDate === getTodayISO(1)
      ? 'Yarın'
      : selectedDate === getTodayISO(-1)
        ? 'Dün'
        : `${Number(selectedDate.split('-')[2])} ${getDayShort(selectedDate)}`;

  const progressPct = dayAppts.length > 0 ? Math.round((doneCount / dayAppts.length) * 100) : 0;
  const nextAppt = dayAppts.find(a => a.status !== 'done') || null;

  container.innerHTML = `
    <!-- Clean Appointment-Only Hero Card (No Kasa/Ciro on Home Screen) -->
    <div class="bg-[#1E293B] text-white rounded-3xl p-4 shadow-md relative overflow-hidden">
      <div class="flex items-start justify-between gap-3">
        <div>
          <p class="text-[10.5px] font-bold tracking-[0.1em] text-slate-400 uppercase">${selectedLabel.toUpperCase()} PROGRAMI</p>
          <div class="flex items-baseline gap-2 mt-1">
            <span class="text-[28px] font-extrabold leading-none">${dayAppts.length}</span>
            <span class="text-[12.5px] font-medium text-slate-300">randevu · ${doneCount} bitti</span>
          </div>
        </div>
        <div class="text-right">
          <p class="text-[10.5px] font-bold tracking-[0.1em] text-slate-400 uppercase">SIRADAKİ</p>
          ${nextAppt ? `
            <p class="text-[18px] font-extrabold text-orange-400 leading-tight mt-0.5">${nextAppt.time}</p>
            <p class="text-[11.5px] font-semibold text-slate-200 truncate max-w-[130px]">${nextAppt.customerName}</p>
          ` : `
            <p class="text-[14px] font-bold text-emerald-400 mt-1">${dayAppts.length > 0 ? 'Tamamlandı ✓' : 'Müsait'}</p>
          `}
        </div>
      </div>
      <!-- Thin Progress Bar -->
      <div class="mt-3.5 h-1.5 w-full bg-slate-700/80 rounded-full overflow-hidden">
        <div class="h-full bg-brand-red rounded-full transition-all duration-300" style="width: ${progressPct}%"></div>
      </div>
    </div>

    <!-- Horizontal 6-Day Date Strip -->
    <div class="grid grid-cols-6 gap-1.5 pt-0.5">
      ${daysStrip.map(d => `
        <button data-date="${d.iso}" class="date-pill flex flex-col items-center justify-center py-2 rounded-2xl border transition active:scale-95 ${
          d.isSelected
            ? 'bg-brand-red text-white border-brand-red shadow-md shadow-orange-700/20'
            : 'bg-white text-slate-800 border-stone-200/80 hover:bg-stone-50'
        }">
          <span class="text-[10.5px] font-semibold ${d.isSelected ? 'text-orange-100' : 'text-stone-400'}">${d.label}</span>
          <span class="text-[16px] font-extrabold leading-snug mt-0.5">${d.dNum}</span>
          <div class="flex items-center gap-[3px] mt-1 h-1.5">
            ${Array.from({ length: Math.min(d.count, 4) }).map(() =>
              `<span class="w-1 h-1 rounded-full ${d.isSelected ? 'bg-white/90' : 'bg-stone-400'}"></span>`
            ).join('')}
          </div>
        </button>
      `).join('')}
    </div>

    <!-- Section Header & + Randevu Button -->
    <div class="flex items-center justify-between pt-1">
      <div>
        <h2 class="text-[17px] font-extrabold text-slate-900 leading-tight">${selectedLabel}</h2>
        <p class="text-[12px] font-medium text-stone-500">${dayAppts.length} randevu · ${pendingCount} bekliyor</p>
      </div>
      <button id="btn-add-randevu" class="bg-[#1E293B] hover:bg-slate-800 text-white text-[13px] font-bold px-3.5 py-2 rounded-xl shadow-sm flex items-center gap-1 active:scale-95 transition">
        <span class="text-[16px] leading-none text-orange-400">+</span> Randevu
      </button>
    </div>

    <!-- Appointment Cards List -->
    <div class="space-y-2.5">
      ${dayAppts.length === 0 ? `
        <div class="bg-white rounded-2xl p-8 text-center border border-stone-200/70">
          <p class="text-stone-500 text-sm font-semibold">Bu gün için henüz randevu yok.</p>
          <p class="text-stone-400 text-xs mt-1">Alttaki asistan butonuna dokunup sesle ekleyebilirsiniz.</p>
        </div>
      ` : dayAppts.map(appt => {
        const timePillStyle = appt.paymentMethod === 'veresiye'
          ? 'bg-amber-50 text-amber-800 border-amber-200/70'
          : appt.paymentMethod === 'bekliyor'
            ? 'bg-[#F4F3EF] text-slate-700 border-stone-200/70'
            : 'bg-emerald-50 text-emerald-700 border-emerald-200/70';

        const badgeHtml = appt.paymentMethod === 'veresiye'
          ? `<span class="inline-block px-2 py-0.5 rounded-md text-[10.5px] font-bold bg-amber-100 text-amber-800">veresiye</span>`
          : appt.paymentMethod === 'bekliyor'
            ? `<span class="inline-block px-2 py-0.5 rounded-md text-[10.5px] font-bold bg-stone-100 text-stone-600">bekliyor</span>`
            : `<span class="inline-block px-2 py-0.5 rounded-md text-[10.5px] font-bold bg-emerald-50 text-emerald-700">${appt.paymentMethod}</span>`;

        return `
          <div data-appt-id="${appt.id}" class="appt-card bg-white rounded-2xl p-3 shadow-[0_1px_3px_rgba(0,0,0,0.04)] border border-stone-200/80 flex items-center justify-between cursor-pointer hover:border-stone-300 active:scale-[0.99] transition">
            <div class="flex items-center gap-3 min-w-0">
              <div class="px-2.5 py-2 rounded-xl border ${timePillStyle} text-center shrink-0 min-w-[60px]">
                <p class="text-[14px] font-extrabold leading-tight">${appt.time}</p>
                <p class="text-[10px] font-bold opacity-80 mt-0.5 truncate">${appt.staff}</p>
              </div>
              <div class="min-w-0">
                <p class="text-[15px] font-bold text-slate-900 leading-tight truncate">${appt.customerName}</p>
                <p class="text-[12px] font-medium text-stone-500 mt-0.5 truncate">${appt.service}</p>
              </div>
            </div>

            <div class="text-right shrink-0 ml-2">
              <p class="text-[15px] font-extrabold text-slate-900 leading-tight">${formatTL(appt.price)}</p>
              <div class="mt-1">${badgeHtml}</div>
            </div>
          </div>
        `;
      }).join('')}
    </div>
  `;

  // Event Listeners
  container.querySelectorAll('.date-pill').forEach(btn => {
    btn.addEventListener('click', () => {
      store.setSelectedDate(btn.dataset.date);
    });
  });

  container.querySelector('#btn-add-randevu')?.addEventListener('click', () => {
    callbacks.openAddAppointment();
  });

  container.querySelectorAll('.appt-card').forEach(card => {
    card.addEventListener('click', () => {
      callbacks.openAppointmentDetail(card.dataset.apptId);
    });
  });
}
