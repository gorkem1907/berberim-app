import { store } from '../store.js';

export function renderNotlarView(container, callbacks) {
  const notes = [...(store.state.notes || [])].sort((a, b) => (b.pinned ? 1 : 0) - (a.pinned ? 1 : 0));

  container.innerHTML = `
    <div class="flex items-center justify-between">
      <div>
        <h2 class="text-[18px] font-extrabold text-slate-900">Not Defteri</h2>
        <p class="text-[12px] font-medium text-stone-500">${notes.length} not · Malzeme, müşteri tercihi veya hatırlatma</p>
      </div>
    </div>

    <!-- Quick Add Note Form -->
    <form id="form-quick-note" class="bg-white rounded-2xl p-3 shadow-[0_1px_3px_rgba(0,0,0,0.04)] border border-stone-200/80 space-y-2">
      <textarea id="input-new-note" rows="2" required placeholder="Not yazın... (Örn: Jilet alınacak, Ahmet enseyi sıfır istiyor)" class="w-full bg-[#F4F3EF] border border-stone-200 rounded-xl px-3 py-2 text-[13.5px] font-medium text-slate-900 focus:outline-none focus:border-brand-red resize-none"></textarea>
      <div class="grid grid-cols-2 gap-2">
        <div>
          <label class="block text-[11px] font-bold text-stone-400 mb-1">📅 Gün (İsteğe bağlı)</label>
          <input id="input-note-date" type="date" aria-label="Hatırlatma Günü" class="w-full bg-[#F4F3EF] border border-stone-200 rounded-xl px-2.5 py-2 text-[12.5px] font-semibold text-slate-800" />
        </div>
        <div>
          <label class="block text-[11px] font-bold text-stone-400 mb-1">⏰ Saat (İsteğe bağlı)</label>
          <input id="input-note-time" type="time" aria-label="Hatırlatma Saati" class="w-full bg-[#F4F3EF] border border-stone-200 rounded-xl px-2.5 py-2 text-[12.5px] font-semibold text-slate-800" />
        </div>
      </div>
      <button type="submit" class="w-full bg-[#1E293B] hover:bg-slate-800 text-white text-[13px] font-bold py-2.5 rounded-xl active:scale-95 transition">
        + Not Ekle
      </button>
    </form>

    <!-- Notes List -->
    <div class="space-y-2.5">
      ${notes.length === 0 ? `
        <div class="bg-white rounded-2xl p-8 text-center border border-stone-200/70">
          <p class="text-stone-500 text-sm font-semibold">Henüz not eklenmemiş.</p>
          <p class="text-stone-400 text-xs mt-1">Yukarıdan yazabilir veya sesle "Not al jilet alınacak" diyebilirsiniz.</p>
        </div>
      ` : notes.map(n => `
        <div class="bg-white rounded-2xl p-3.5 shadow-[0_1px_3px_rgba(0,0,0,0.04)] border ${n.pinned ? 'border-amber-300 bg-amber-50/40' : 'border-stone-200/80'} space-y-2">
          <p class="text-[14px] font-semibold text-slate-900 whitespace-pre-wrap leading-snug">${n.text}</p>
          ${n.reminderDate && n.reminderTime ? `
            <span class="inline-block px-2 py-0.5 rounded-lg bg-orange-50 border border-orange-200 text-brand-red text-[11px] font-bold">
              ⏰ Hatırlatma: ${n.reminderDate} · ${n.reminderTime}
            </span>
          ` : ''}
          <div class="flex items-center justify-between pt-1">
            <span class="text-[11px] font-medium text-stone-400">${n.date} · ${n.time}</span>
            <div class="flex items-center gap-1.5">
              <button type="button" data-pin-id="${n.id}" class="btn-note-pin px-2.5 py-1 rounded-lg text-[11.5px] font-bold border ${n.pinned ? 'bg-amber-100 border-amber-300 text-amber-900' : 'bg-stone-50 border-stone-200 text-stone-600'}">
                ${n.pinned ? '📌 Sabitli' : '📌 Sabitle'}
              </button>
              <button type="button" data-del-id="${n.id}" class="btn-note-del px-2.5 py-1 rounded-lg text-[11.5px] font-bold bg-red-50 border border-red-200 text-brand-red">
                🗑️ Sil
              </button>
            </div>
          </div>
        </div>
      `).join('')}
    </div>
  `;

  container.querySelector('#form-quick-note')?.addEventListener('submit', (e) => {
    e.preventDefault();
    const inp = container.querySelector('#input-new-note');
    const rDate = container.querySelector('#input-note-date')?.value || '';
    const rTime = container.querySelector('#input-note-time')?.value || '';
    if (inp && inp.value.trim()) {
      store.addNote(inp.value, rDate, rTime);
      callbacks.showToast(rDate && rTime ? 'Hatırlatmalı not eklendi' : 'Not eklendi', 'success');
    }
  });

  container.querySelectorAll('.btn-note-pin').forEach(btn => {
    btn.addEventListener('click', () => store.toggleNotePin(btn.dataset.pinId));
  });

  container.querySelectorAll('.btn-note-del').forEach(btn => {
    btn.addEventListener('click', () => {
      store.deleteNote(btn.dataset.delId);
      callbacks.showToast('Not silindi', 'info');
    });
  });
}
