import { store, formatTL, getTodayISO } from './store.js';

const TURKISH_NUMBERS = {
  'bir': 1, 'iki': 2, 'üç': 3, 'üçte': 3, 'üçe': 3, 'dört': 4, 'dörtte': 4, 'dörde': 4,
  'beş': 5, 'beşte': 5, 'beşe': 5, 'altı': 6, 'altıda': 6, 'altıya': 6,
  'yedi': 7, 'yedide': 7, 'yediye': 7, 'sekiz': 8, 'sekizde': 8, 'sekize': 8,
  'dokuz': 9, 'dokuzda': 9, 'dokuz': 9, 'on': 10, 'onda': 10, 'ona': 10,
  'onbir': 11, 'on bir': 11, 'oniki': 12, 'on iki': 12
};

function capitalize(str) {
  return str
    .split(/\s+/)
    .filter(Boolean)
    .map(w => w.charAt(0).toLocaleUpperCase('tr-TR') + w.slice(1).toLocaleLowerCase('tr-TR'))
    .join(' ');
}

function stripTurkishSuffix(word) {
  // Strip common dative/possessive suffixes like 'a, 'e, 'ya, 'ye, 'na, 'ne, 'ten, 'tan
  return word.replace(/['’](a|e|ya|ye|na|ne|ta|te|da|de|tan|ten|dan|den|ın|in|un|ün)$/i, '');
}

function extractAmount(text) {
  const match = text.match(/(\d+(?:[.,]\d+)?)\s*(?:tl|lira|₺)?/i);
  if (match) {
    return parseInt(match[1].replace(/[.,]/g, ''), 10);
  }
  return null;
}

function extractTime(text) {
  // Match HH:MM or HH.MM
  const hhmm = text.match(/\b(\d{1,2})[:.](\d{2})\b/);
  if (hhmm) {
    let h = parseInt(hhmm[1], 10);
    const m = hhmm[2];
    if (h >= 1 && h <= 7) h += 12;
    return `${String(h).padStart(2, '0')}:${m}`;
  }

  // Match "saat 8'e", "saat 3", "saat 15"
  const saatNum = text.match(/saat\s+(\d{1,2})(?:['’]?(?:e|a|te|ta|de|da))?/i);
  if (saatNum) {
    let h = parseInt(saatNum[1], 10);
    const hasBucuk = /buçuk/i.test(text);
    if (h >= 1 && h <= 7) h += 12;
    return `${String(h).padStart(2, '0')}:${hasBucuk ? '30' : '00'}`;
  }

  // Match Turkish word numbers after saat: "saat üçte", "saat beşte"
  const lower = text.toLocaleLowerCase('tr-TR');
  for (const [word, num] of Object.entries(TURKISH_NUMBERS)) {
    if (lower.includes(`saat ${word}`) || lower.includes(`saat ${word}`)) {
      let h = num;
      if (h >= 1 && h <= 7) h += 12;
      const hasBucuk = /buçuk/i.test(lower);
      return `${String(h).padStart(2, '0')}:${hasBucuk ? '30' : '00'}`;
    }
  }

  return '15:00';
}

function detectService(text) {
  const lower = text.toLocaleLowerCase('tr-TR');
  const services = store.state.services || [];
  const findByKeyword = (kw, fallbackName, fallbackPrice) => {
    const found = services.find(s => s.name.toLocaleLowerCase('tr-TR').includes(kw));
    return found ? { name: found.name, price: found.price } : { name: fallbackName, price: fallbackPrice };
  };

  const hasSac = /saç/i.test(lower);
  const hasSakal = /sakal/i.test(lower);
  if (hasSac && hasSakal) {
    const combo = services.find(s => /saç/i.test(s.name) && /sakal/i.test(s.name));
    return combo ? { name: combo.name, price: combo.price } : { name: 'Saç + Sakal', price: 400 };
  }
  if (hasSakal) return findByKeyword('sakal', 'Sakal', 150);
  if (/cilt/i.test(lower)) return findByKeyword('cilt', 'Cilt bakımı', 250);
  if (/çocuk/i.test(lower)) return findByKeyword('çocuk', 'Çocuk tıraşı', 200);
  return findByKeyword('saç kesimi', 'Saç kesimi', 300);
}

export function processVoiceCommand(rawText) {
  const text = rawText.trim();
  const lower = text.toLocaleLowerCase('tr-TR');

  if (!text) {
    return { ok: false, message: 'Lütfen bir komut söyleyin veya yazın.' };
  }

  // 0. Action: Not Al / Not Ekle ("Not al jilet alınacak") OR when currently on Notlar tab
  const isExplicitNote = /^(?:not al|not ekle|not yaz|notum)\b/i.test(lower);
  const isNotlarTabGeneral = window.__barvoActiveTab === 'notlar' && !/randevu|veresiye|avans|fatura|ne kadar|borç/i.test(lower);
  if (isExplicitNote || isNotlarTabGeneral) {
    const noteText = isExplicitNote
      ? text.replace(/^(?:not al|not ekle|not yaz|notum)[:\s]*/i, '').trim()
      : text;
    if (!noteText) {
      return { ok: false, message: 'Ne not almamı istersiniz? Örn: "Not al jilet alınacak"' };
    }
    store.addNote(noteText);
    return {
      ok: true,
      type: 'action',
      title: 'Not Kaydedildi',
      message: `"${noteText}" not defterine eklendi.`,
      navigateTo: 'notlar'
    };
  }

  // 1. Query: "Bugün ne kadar kazandım?" / "Kasada ne kadar para var?"
  if (/ne kadar kazan|ciro|kasa durum|kasada.*ne kadar|kasa.*ne kadar|ne kadar para|bugün.*kazanç/i.test(lower)) {
    const today = getTodayISO(0);
    const txs = store.state.transactions.filter(t => t.date === today);
    const totalIn = txs.filter(t => t.type === 'in').reduce((s, t) => s + t.amount, 0);
    const totalOut = txs.filter(t => t.type === 'out').reduce((s, t) => s + t.amount, 0);
    const net = totalIn - totalOut;
    return {
      ok: true,
      type: 'answer',
      title: 'Günlük Kazanç Özeti',
      message: `Bugün kasaya ${formatTL(totalIn)} girdi, ${formatTL(totalOut)} çıktı. Cebe kalan net kazanç: ${formatTL(net)}.`
    };
  }

  // 2. Query: "Ahmet'in veresiye borcu ne kadar?" or "Kim ne kadar borçlu?"
  if (/borç|veresiye.*ne kadar|borcu.*ne kadar|alacak/i.test(lower) && !/yaz/i.test(lower)) {
    // Check if asking about a specific customer
    const personMatch = text.match(/^([A-Za-zÇĞİÖŞÜçğıöşü\s]+?)['’]?(?:in|ın|un|ün|nin|nın|nun|nün)?\s+(?:veresiye\s+)?borc/i);
    if (personMatch && !/kim/i.test(personMatch[1])) {
      const targetName = capitalize(stripTurkishSuffix(personMatch[1].trim()));
      const debt = store.getCustomerTotalDebt(targetName);
      return {
        ok: true,
        type: 'answer',
        title: `${targetName} Veresiye Durumu`,
        message: debt > 0 ? `${targetName} adlı müşterinin toplam ${formatTL(debt)} veresiye borcu var.` : `${targetName} adlı müşterinin veresiye borcu bulunmuyor.`
      };
    }

    const debtors = store.getAllDebtors();
    if (debtors.length === 0) {
      return { ok: true, type: 'answer', title: 'Veresiye Durumu', message: 'Şu anda kimsenin veresiye borcu yok.' };
    }
    const total = debtors.reduce((s, d) => s + d.totalDebt, 0);
    const listText = debtors.slice(0, 4).map(d => `${d.name}: ${formatTL(d.totalDebt)}`).join(', ');
    return {
      ok: true,
      type: 'answer',
      title: `Toplam Alacak: ${formatTL(total)}`,
      message: `Borçlular: ${listText}${debtors.length > 4 ? ` ve ${debtors.length - 4} kişi daha.` : '.'}`
    };
  }

  // 2b. Query: "Mehmet'in son randevusunu göster"
  if (/son randevu|randevusunu göster/i.test(lower)) {
    const cleanName = text
      .replace(/(?:son randevu(?:su)?(?:nu)?|göster|bul|bak)/gi, ' ')
      .replace(/\s+/g, ' ')
      .trim();
    const targetName = cleanName ? capitalize(stripTurkishSuffix(cleanName.split(' ')[0])) : '';
    const appts = (store.state.appointments || [])
      .filter(a => !targetName || a.customerName.toLocaleLowerCase('tr-TR').includes(targetName.toLocaleLowerCase('tr-TR')))
      .sort((a, b) => (b.date + b.time).localeCompare(a.date + a.time));

    if (appts.length === 0) {
      return { ok: true, type: 'answer', title: 'Randevu Bulunamadı', message: `${targetName || 'Bu müşteri'} için kayıtlı randevu bulunamadı.` };
    }
    const last = appts[0];
    store.setSelectedDate(last.date);
    return {
      ok: true,
      type: 'answer',
      title: `${last.customerName} — Son Randevu`,
      message: `${last.date} saat ${last.time} · ${last.service} (${formatTL(last.price)}, ${last.paymentMethod}).`
    };
  }

  // 2c. Action: Move appointment time ("Yarın saat 11'deki randevuyu 12'ye al")
  if (/(?:randevu(?:yu)?|saat).*(?:al|taşı|ertele|değiştir)/i.test(lower) && /\d{1,2}/.test(lower)) {
    const times = [...lower.matchAll(/(\d{1,2})(?::(\d{2}))?/g)].map(m => {
      let h = parseInt(m[1], 10);
      if (h >= 1 && h <= 7) h += 12;
      return `${String(h).padStart(2, '0')}:${m[2] || '00'}`;
    });
    if (times.length >= 2) {
      const fromTime = times[0];
      const toTime = times[1];
      const targetDate = /yarın/i.test(lower) ? getTodayISO(1) : getTodayISO(0);
      const appt = store.state.appointments.find(a => a.date === targetDate && a.time === fromTime);
      if (!appt) {
        return { ok: false, message: `${/yarın/i.test(lower) ? 'Yarın' : 'Bugün'} saat ${fromTime} için randevu bulunamadı.` };
      }
      appt.time = toTime;
      store.notify();
      store.setSelectedDate(targetDate);
      return {
        ok: true,
        type: 'action',
        title: 'Randevu Saati Güncellendi',
        message: `${appt.customerName} randevusu ${fromTime} → ${toTime} olarak değiştirildi.`,
        navigateTo: 'randevu'
      };
    }
  }

  // 3. Query: "Çırağa ne kadar vereceğim?"
  if (/çırağa ne kadar|çırak.*ne kadar|hakediş/i.test(lower) && !/avans|verdim/i.test(lower)) {
    const cirak = store.state.staff.find(s => s.name.toLowerCase() === 'çırak') || store.state.staff[store.state.staff.length - 1];
    const appts = store.state.appointments.filter(a => a.staff.toLowerCase() === cirak.name.toLowerCase() && a.status === 'done');
    const rev = appts.reduce((s, a) => s + a.price, 0);
    const earned = Math.round((rev * cirak.commissionRate) / 100);
    const adv = (cirak.advances || []).reduce((s, a) => s + a.amount, 0);
    const bal = earned - adv;
    return {
      ok: true,
      type: 'answer',
      title: `${cirak.name} Hesabı`,
      message: `Hakediş: ${formatTL(earned)}, Verilen avans: ${formatTL(adv)}. ${bal >= 0 ? `Ödenecek bakiye: ${formatTL(bal)}` : `Fazla avans: ${formatTL(Math.abs(bal))}`}.`
    };
  }

  // 4. Action: Çırak / Personel Avans ("Çırağa 500 lira avans verdim")
  if (/avans/i.test(lower)) {
    const amount = extractAmount(lower) || 500;
    let staffName = 'Çırak';
    for (const s of store.state.staff) {
      if (lower.includes(s.name.toLocaleLowerCase('tr-TR'))) {
        staffName = s.name;
        break;
      }
    }
    store.addStaffAdvance(staffName, amount, 'Sesli komut ile avans');
    return {
      ok: true,
      type: 'action',
      title: 'Avans Kaydedildi',
      message: `${staffName} için ${formatTL(amount)} avans eklendi ve kasadan düşüldü.`,
      navigateTo: 'cirak'
    };
  }

  // 5. Action: Veresiye Yaz ("Hasan'a 200 lira veresiye yaz")
  if (/veresiye/i.test(lower)) {
    const amount = extractAmount(lower) || 200;
    const words = text.split(/\s+/);
    const rawName = stripTurkishSuffix(words[0]);
    const customerName = capitalize(rawName);
    store.addVeresiyeDebt(customerName, amount, 'Sesli komut ile veresiye');
    return {
      ok: true,
      type: 'action',
      title: 'Veresiye Yazıldı',
      message: `${customerName} hesabına ${formatTL(amount)} veresiye borcu eklendi.`,
      navigateTo: 'veresiye'
    };
  }

  // 6. Action: Gider / Fatura ("Elektrik faturası 1240 lira")
  if (!/randevu/i.test(lower) && /(?:^|\s)(fatura(?:sı)?|kira|gider|masraf|elektrik|su|doğalgaz|çay|malzeme)(?=\s|$)/i.test(lower)) {
    const amount = extractAmount(lower);
    if (!amount) {
      return { ok: false, message: 'Gider tutarını anlayamadım. Örn: "Elektrik faturası 1240 lira"' };
    }
    const title = capitalize(text.replace(/\d+(?:[.,]\d+)?\s*(?:tl|lira|₺)?/gi, '').trim()) || 'Dükkân Gideri';
    store.addTransaction({
      type: 'out',
      method: 'nakit',
      title,
      subtitle: 'Gider · Sesli kayıt',
      amount
    });
    return {
      ok: true,
      type: 'action',
      title: 'Gider İşlendi',
      message: `"${title}" için ${formatTL(amount)} kasadan çıkış yapıldı.`,
      navigateTo: 'kasa'
    };
  }

  // 7. Action: Müşteri Para Verdi ("Mehmet 300 lira verdi" / "Burak 300 lira ödeme yaptı")
  if (/verdi|ödedi|ödeme yaptı|aldım|tahsil/i.test(lower) && !/avans/i.test(lower)) {
    const amount = extractAmount(lower);
    if (!amount) {
      return { ok: false, message: 'Tutarı anlayamadım. Örn: "Mehmet 300 lira verdi"' };
    }
    const words = text.split(/\s+/);
    const customerName = capitalize(stripTurkishSuffix(words[0]));
    const method = /kart/i.test(lower) ? 'kart' : 'nakit';
    const existingDebt = store.getCustomerTotalDebt(customerName);

    if (existingDebt > 0) {
      store.collectCustomerDebt(customerName, amount, method);
      return {
        ok: true,
        type: 'action',
        title: 'Tahsilat Alındı',
        message: `${customerName} müşterisinden ${formatTL(amount)} (${method}) alındı ve borcundan düşüldü.`,
        navigateTo: 'kasa'
      };
    } else {
      store.addTransaction({
        type: 'in',
        method,
        title: customerName,
        subtitle: `${method === 'kart' ? 'Kart' : 'Nakit'} · Sesli giriş`,
        amount
      });
      return {
        ok: true,
        type: 'action',
        title: 'Kasaya Gelir Eklendi',
        message: `${customerName} için ${formatTL(amount)} (${method}) kasaya işlendi.`,
        navigateTo: 'kasa'
      };
    }
  }

  // 8. Action: Randevu Ekle ("Yarın saat üçte Ahmet saç sakal" / "Salı günü saat 18:00 Ahmet can")
  const weekdayMap = { pazar: 0, pazartesi: 1, salı: 2, çarşamba: 3, perşembe: 4, cuma: 5, cumartesi: 6 };
  let dayOffset = 0;
  let dayLabel = 'Bugün';
  if (/yarın/i.test(lower)) {
    dayOffset = 1;
    dayLabel = 'Yarın';
  } else {
    for (const [wName, wIdx] of Object.entries(weekdayMap)) {
      if (new RegExp(`(?:^|\\s)${wName}(?:\\s|$)`, 'i').test(lower)) {
        const todayIdx = new Date().getDay();
        dayOffset = (wIdx - todayIdx + 7) % 7;
        dayLabel = wName.charAt(0).toLocaleUpperCase('tr-TR') + wName.slice(1);
        break;
      }
    }
  }
  const dateISO = getTodayISO(dayOffset);
  const time = extractTime(lower);
  const serviceObj = detectService(lower);

  // Extract customer name by removing known keywords (avoid \b for Turkish Unicode chars)
  const cleaned = text
    .replace(/(?:^|\s)(yarın|bugün|pazartesi|salı|çarşamba|perşembe|cuma|cumartesi|pazar|günü|saat|randevu(?:su)?|oluştur|yaz|ekle|al|için|saç|sakal|cilt|bakımı|çocuk|tıraşı|kesimi|kesim|buçuk)(?=\s|$)/gi, ' ')
    .replace(/(?:^|\s)\d{1,2}(?:[:.]\d{2})?(?:['’]?(?:e|a|te|ta|de|da))?(?=\s|$)/gi, ' ')
    .replace(/(?:^|\s)(bir|iki|üç|üçte|üçe|dört|dörtte|dörde|beş|beşte|beşe|altı|altıda|altıya|yedi|yedide|yediye|sekiz|sekizde|sekize|dokuz|dokuzda|on|onda|ona)(?=\s|$)/gi, ' ')
    .replace(/\s+/g, ' ')
    .trim();

  const customerName = cleaned
    ? cleaned.split(' ').map(w => capitalize(stripTurkishSuffix(w))).join(' ')
    : 'Misafir Müşteri';

  // Detect staff if mentioned
  let staffName = 'Usta';
  for (const s of store.state.staff) {
    if (lower.includes(s.name.toLocaleLowerCase('tr-TR'))) {
      staffName = s.name;
      break;
    }
  }

  const apptPayload = {
    date: dateISO,
    time,
    staff: staffName,
    customerName,
    service: serviceObj.name,
    price: serviceObj.price,
    paymentMethod: 'bekliyor'
  };

  // Check if customerName matches an existing registered customer or phonebook contact
  const contacts = store.getAllContacts();
  const qLower = customerName.toLocaleLowerCase('tr-TR');
  const matchedContact = contacts.find(c => c.name.toLocaleLowerCase('tr-TR') === qLower) ||
    (qLower.length >= 3 ? contacts.find(c => c.name.toLocaleLowerCase('tr-TR').includes(qLower) || qLower.includes(c.name.toLocaleLowerCase('tr-TR'))) : null);

  if (matchedContact) {
    const debt = store.getCustomerTotalDebt(matchedContact.name);
    return {
      ok: true,
      type: 'confirm_match',
      title: 'Kayıtlı Kişi Eşleşti',
      message: `${matchedContact.name}${matchedContact.phone ? ` (${matchedContact.phone})` : ''}${debt > 0 ? ` · Borç: ${formatTL(debt)}` : ''} ile eşleştirilsin mi?`,
      matchedContact,
      apptPayload
    };
  }

  const conflict = store.findAppointmentConflict(dateISO, time, 'Usta');
  if (conflict) {
    return {
      ok: false,
      message: `⚠️ ${dayLabel} saat ${time}'te zaten ${conflict.customerName} randevusu var! Başka bir saat söyleyin.`
    };
  }

  store.addAppointment(apptPayload);
  store.setSelectedDate(dateISO);

  return {
    ok: true,
    type: 'action',
    title: 'Randevu Oluşturuldu',
    message: `${dayLabel} saat ${time} — ${customerName} randevu oluşturuldu.`,
    navigateTo: 'randevu'
  };
}
