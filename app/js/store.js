// Central Reactive Store & LocalStorage + Firestore Cloud Persistence
import { fbSaveUserState, fbLoadUserState } from './firebase.js';

const STORAGE_KEY = 'berber_app_state_v1';

export function getTodayISO(offsetDays = 0) {
  const d = new Date();
  d.setDate(d.getDate() + offsetDays);
  const year = d.getFullYear();
  const month = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

export function formatTL(amount) {
  const num = Number(amount) || 0;
  return `${num.toLocaleString('tr-TR')} ₺`;
}

export function formatDateHeader(isoStr) {
  const [y, m, d] = isoStr.split('-').map(Number);
  const date = new Date(y, m - 1, d);
  const months = ['Ocak', 'Şubat', 'Mart', 'Nisan', 'Mayıs', 'Haziran', 'Temmuz', 'Ağustos', 'Eylül', 'Ekim', 'Kasım', 'Aralık'];
  const days = ['Pazar', 'Pazartesi', 'Salı', 'Çarşamba', 'Perşembe', 'Cuma', 'Cumartesi'];
  return `${d} ${months[date.getMonth()]} ${days[date.getDay()]}`;
}

export function getDayShort(isoStr) {
  const [y, m, d] = isoStr.split('-').map(Number);
  const date = new Date(y, m - 1, d);
  const days = ['Paz', 'Pzt', 'Sal', 'Çar', 'Per', 'Cum', 'Cmt'];
  return days[date.getDay()];
}

function createInitialState() {
  const today = getTodayISO(0);

  return {
    shopName: 'Berber Salonu',
    userEmail: '',
    userPasswordHash: '',
    isLoggedIn: false,
    shopLogo: '',
    notificationsEnabled: true,
    reminderLeadMinutes: 60, // 15 | 30 | 60
    reminderTemplate: "Merhaba {musteri}, {sure} sonra saat {saat}'te {salon} salonumuzda {hizmet} randevunuz olduğunu hatırlatmak isteriz. Görüşmek üzere!",
    handsFreeEnabled: false,
    voiceFeedbackEnabled: true,
    kasaPin: '', // empty = no PIN, e.g. '1234' = PIN protected
    staffMembers: [], // [{ id, name, code }]
    staffMode: false,
    staffName: '',
    salonCode: '',
    subscription: {
      plan: 'trial', // 'trial' | 'free' | 'pro'
      trialStartDate: today,
      trialDays: 7,
      proExpiresAt: '',
      autoRenew: true,
      voiceUsage: { date: today, count: 0 }
    },
    selectedDate: today,
    kasaPeriod: 'gun', // 'gun' | 'hafta' | 'ay'
    services: [
      { id: 's1', name: 'Saç kesimi', price: 300 },
      { id: 's2', name: 'Sakal', price: 150 },
      { id: 's3', name: 'Saç + Sakal', price: 400 },
      { id: 's4', name: 'Çocuk tıraşı', price: 200 },
      { id: 's5', name: 'Cilt bakımı', price: 250 },
      { id: 's6', name: 'Yıkama & Fön', price: 100 },
    ],
    staff: [
      { id: 'st1', name: 'Usta', role: 'İşletme Sahibi', commissionRate: 100, advances: [] },
      { id: 'st2', name: 'Kalfa', role: 'Kalfa', commissionRate: 45, advances: [] },
      { id: 'st3', name: 'Çırak', role: 'Çırak', commissionRate: 25, advances: [] },
    ],
    customers: [],
    phonebook: [],
    appointments: [],
    transactions: [],
    notes: [],
  };
}

class Store {
  constructor() {
    this.listeners = new Set();
    this.uid = null;
    this.cloudTimer = null;
    this.state = this.load();
  }

  async loadFromCloud(uid) {
    this.uid = uid;
    const cloudState = await fbLoadUserState(uid);
    if (cloudState) {
      this.state = { ...createInitialState(), ...cloudState, isLoggedIn: true };
      this.save(this.state);
      this.listeners.forEach(fn => fn(this.state));
    } else if (uid) {
      // First time on cloud: start clean so previous user's localStorage never leaks
      this.state = { ...createInitialState(), isLoggedIn: true };
      this.save(this.state);
      fbSaveUserState(uid, this.state);
      this.listeners.forEach(fn => fn(this.state));
    }
  }

  load() {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (raw) {
        return JSON.parse(raw);
      }
    } catch (e) {
      console.warn('LocalStorage read failed, using initial state');
    }
    const init = createInitialState();
    this.save(init);
    return init;
  }

  save(state = this.state) {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
    } catch (e) {
      console.warn('LocalStorage write failed');
    }
  }

  subscribe(fn) {
    this.listeners.add(fn);
    return () => this.listeners.delete(fn);
  }

  notify() {
    this.save();
    if (this.uid) {
      clearTimeout(this.cloudTimer);
      this.cloudTimer = setTimeout(() => fbSaveUserState(this.uid, this.state), 600);
    }
    this.listeners.forEach(fn => fn(this.state));
  }

  resetData() {
    this.state = createInitialState();
    this.notify();
  }

  resetKasa() {
    this.state.transactions = [];
    this.notify();
  }

  setSelectedDate(dateISO) {
    this.state.selectedDate = dateISO;
    this.notify();
  }

  setKasaPeriod(period) {
    this.state.kasaPeriod = period;
    this.notify();
  }

  setShopName(name) {
    this.state.shopName = name.trim() || 'Berber Salonu';
    this.notify();
  }

  addStaffMember(name, code) {
    if (!this.state.staffMembers) this.state.staffMembers = [];
    this.state.staffMembers.push({
      id: 'stf_' + Date.now(),
      name: name.trim(),
      code: code.trim()
    });
    this.notify();
  }

  removeStaffMember(id) {
    this.state.staffMembers = (this.state.staffMembers || []).filter(s => s.id !== id);
    this.notify();
  }

  setStaffSession(ownerUid, staffName) {
    this.uid = ownerUid;
    this.state.staffMode = true;
    this.state.staffName = staffName;
    this.state.isLoggedIn = true;
    this.notify();
  }

  clearStaffSession() {
    this.uid = null;
    this.state.staffMode = false;
    this.state.staffName = '';
    this.state.isLoggedIn = false;
    this.notify();
  }

  setShopLogo(dataUrl) {
    this.state.shopLogo = dataUrl || '';
    this.notify();
  }

  setNotificationsEnabled(enabled) {
    this.state.notificationsEnabled = Boolean(enabled);
    this.notify();
  }

  setReminderLeadMinutes(mins) {
    this.state.reminderLeadMinutes = Number(mins) || 60;
    this.notify();
  }

  setReminderTemplate(tpl) {
    this.state.reminderTemplate = (tpl || '').trim() || "Merhaba {musteri}, {sure} sonra saat {saat}'te {salon} salonumuzda {hizmet} randevunuz olduğunu hatırlatmak isteriz. Görüşmek üzere!";
    this.notify();
  }

  setHandsFreeEnabled(enabled) {
    this.state.handsFreeEnabled = Boolean(enabled);
    this.notify();
  }

  setVoiceFeedbackEnabled(enabled) {
    this.state.voiceFeedbackEnabled = Boolean(enabled);
    this.notify();
  }

  setKasaPin(pin) {
    this.state.kasaPin = (pin || '').trim();
    this.notify();
  }

  getTrialDaysLeft() {
    const sub = this.state.subscription || { plan: 'trial', trialStartDate: getTodayISO(0), trialDays: 7 };
    if (sub.plan !== 'trial') return 0;
    const start = new Date(sub.trialStartDate || getTodayISO(0));
    const now = new Date(getTodayISO(0));
    const elapsed = Math.floor((now - start) / (1000 * 60 * 60 * 24));
    return Math.max(0, (sub.trialDays || 7) - elapsed);
  }

  isPro() {
    const sub = this.state.subscription;
    if (!sub) return true;
    if (sub.plan === 'pro') return true;
    if (sub.plan === 'trial' && this.getTrialDaysLeft() > 0) return true;
    return false;
  }

  setUserEmail(email) {
    this.state.userEmail = (email || '').trim();
    this.notify();
  }

  setAuthCredentials(email, passwordHash) {
    this.state.userEmail = (email || '').trim();
    if (passwordHash) this.state.userPasswordHash = passwordHash;
    this.state.isLoggedIn = true;
    this.notify();
  }

  setLoggedIn(val) {
    this.state.isLoggedIn = Boolean(val);
    this.notify();
  }

  setPlan(plan, durationDays = 365) {
    if (!this.state.subscription) {
      this.state.subscription = { plan, trialStartDate: getTodayISO(0), trialDays: 7, proExpiresAt: '', voiceUsage: { date: getTodayISO(0), count: 0 } };
    } else {
      this.state.subscription.plan = plan;
    }
    if (plan === 'pro') {
      this.state.subscription.proExpiresAt = getTodayISO(durationDays);
      this.state.subscription.autoRenew = true;
    }
    this.notify();
  }

  cancelProRenewal() {
    if (this.state.subscription) {
      this.state.subscription.autoRenew = false;
      this.notify();
    }
  }

  getProDaysLeft() {
    const exp = this.state.subscription?.proExpiresAt;
    if (!exp) return 365;
    const diff = Math.ceil((new Date(exp) - new Date(getTodayISO(0))) / (1000 * 60 * 60 * 24));
    return Math.max(0, diff);
  }

  canUseVoiceCommand() {
    if (this.isPro()) return { allowed: true, remaining: Infinity };
    const today = getTodayISO(0);
    const usage = this.state.subscription?.voiceUsage || { date: today, count: 0 };
    const count = usage.date === today ? usage.count : 0;
    const limit = 10;
    return { allowed: count < limit, remaining: Math.max(0, limit - count) };
  }

  incrementVoiceUsage() {
    const today = getTodayISO(0);
    if (!this.state.subscription) return;
    if (!this.state.subscription.voiceUsage || this.state.subscription.voiceUsage.date !== today) {
      this.state.subscription.voiceUsage = { date: today, count: 1 };
    } else {
      this.state.subscription.voiceUsage.count += 1;
    }
    this.notify();
  }

  canAddCustomer() {
    if (this.isPro()) return true;
    return (this.state.customers || []).length < 30;
  }

  getCustomer(name) {
    const lower = name.trim().toLowerCase();
    return this.state.customers.find(c => c.name.toLowerCase() === lower || c.name.toLowerCase().includes(lower));
  }

  ensureCustomer(name, phone = '') {
    let cust = this.getCustomer(name);
    if (!cust) {
      cust = {
        id: 'c_' + Date.now() + Math.random().toString(36).slice(2, 5),
        name: name.trim(),
        phone: phone.trim() || '0532 000 00 00',
        oldDebt: 0
      };
      this.state.customers.push(cust);
    } else if (phone && phone.trim()) {
      cust.phone = phone.trim();
    }
    return cust;
  }

  updateCustomerPhone(customerName, phone) {
    const cust = this.ensureCustomer(customerName, phone);
    cust.phone = phone.trim();
    this.notify();
    return cust;
  }

  deleteCustomer(customerName) {
    const lower = customerName.trim().toLowerCase();
    this.state.customers = (this.state.customers || []).filter(
      c => c.name.toLowerCase() !== lower
    );
    this.state.phonebook = (this.state.phonebook || []).filter(
      p => p.name.toLowerCase() !== lower
    );
    this.notify();
  }

  getAllContacts() {
    const map = new Map();
    for (const c of (this.state.customers || [])) {
      if (c.name) {
        map.set(c.name.toLowerCase(), { name: c.name, phone: c.phone || '', source: 'Müşteri' });
      }
    }
    for (const p of (this.state.phonebook || [])) {
      if (p.name && !map.has(p.name.toLowerCase())) {
        map.set(p.name.toLowerCase(), { name: p.name, phone: p.phone || '', source: 'Rehber' });
      }
    }
    return Array.from(map.values()).sort((a, b) => a.name.localeCompare(b.name, 'tr'));
  }

  importVcfContacts(vcfText) {
    if (!this.state.phonebook) this.state.phonebook = [];
    const cards = vcfText.split(/BEGIN:VCARD/i).slice(1);
    let added = 0;

    for (const card of cards) {
      const fnMatch = card.match(/^FN[^:]*:(.*)$/mi);
      const nMatch = card.match(/^N[^:]*:(.*)$/mi);
      const telMatch = card.match(/^TEL[^:]*:(.*)$/mi);

      let name = fnMatch ? fnMatch[1].trim() : '';
      if (!name && nMatch) {
        name = nMatch[1].split(';').filter(Boolean).reverse().join(' ').trim();
      }
      const phone = telMatch ? telMatch[1].trim() : '';

      if (name && phone) {
        const exists = this.state.phonebook.some(p => p.name.toLowerCase() === name.toLowerCase());
        if (!exists) {
          this.state.phonebook.push({ name, phone });
          added++;
        }
      }
    }
    this.notify();
    return added;
  }

  updateServices(servicesList) {
    this.state.services = servicesList.map((s, idx) => ({
      id: s.id || `s_${Date.now()}_${idx}`,
      name: s.name.trim(),
      price: Number(s.price) || 0
    })).filter(s => s.name);
    this.notify();
  }

  updateAppointmentPrice(apptId, newPrice) {
    const appt = this.state.appointments.find(a => a.id === apptId);
    if (!appt) return;
    const price = Number(newPrice) || 0;
    appt.price = price;
    const tx = this.state.transactions.find(t => t.apptId === apptId);
    if (tx) {
      tx.amount = price;
    }
    this.notify();
  }

  // Compute total debt for a customer (oldDebt + veresiye appointments)
  getCustomerTotalDebt(customerName) {
    const cust = this.getCustomer(customerName);
    const oldDebt = cust ? (cust.oldDebt || 0) : 0;
    const veresiyeAppts = this.state.appointments
      .filter(a => a.customerName.toLowerCase() === customerName.toLowerCase() && a.paymentMethod === 'veresiye')
      .reduce((sum, a) => sum + (Number(a.price) || 0), 0);
    return oldDebt + veresiyeAppts;
  }

  getAllDebtors() {
    const map = new Map();
    for (const c of this.state.customers) {
      if (c.oldDebt > 0) {
        map.set(c.name.toLowerCase(), {
          name: c.name,
          phone: c.phone,
          oldDebt: c.oldDebt,
          veresiyeItems: [],
          totalDebt: c.oldDebt
        });
      }
    }
    for (const a of this.state.appointments) {
      if (a.paymentMethod === 'veresiye') {
        const key = a.customerName.toLowerCase();
        if (!map.has(key)) {
          const cust = this.getCustomer(a.customerName);
          map.set(key, {
            name: a.customerName,
            phone: cust ? cust.phone : '0532 000 00 00',
            oldDebt: 0,
            veresiyeItems: [],
            totalDebt: 0
          });
        }
        const entry = map.get(key);
        entry.veresiyeItems.push(a);
        entry.totalDebt += Number(a.price) || 0;
      }
    }
    return Array.from(map.values()).sort((a, b) => b.totalDebt - a.totalDebt);
  }

  findAppointmentConflict(date, time, staff = '') {
    return (this.state.appointments || []).find(a =>
      a.date === date &&
      a.time === time &&
      a.status !== 'done' &&
      (!staff || !a.staff || a.staff === staff)
    ) || null;
  }

  addAppointment({ date, time, staff, customerName, phone = '', service, price, paymentMethod = 'bekliyor' }) {
    this.ensureCustomer(customerName, phone);
    const id = 'a_' + Date.now();
    const status = paymentMethod === 'bekliyor' ? 'pending' : 'done';
    const appt = {
      id,
      date: date || this.state.selectedDate,
      time: time || '12:00',
      staff: staff || 'Usta',
      customerName: customerName.trim(),
      service: service || 'Saç kesimi',
      price: Number(price) || 300,
      paymentMethod,
      status
    };
    this.state.appointments.push(appt);

    if (paymentMethod === 'nakit' || paymentMethod === 'kart') {
      this.state.transactions.unshift({
        id: 't_' + Date.now(),
        apptId: id,
        date: getTodayISO(0),
        time: appt.time,
        type: 'in',
        method: paymentMethod,
        title: appt.customerName,
        subtitle: `${paymentMethod === 'kart' ? 'Kart' : 'Nakit'} · ${appt.service}`,
        amount: appt.price
      });
    }
    this.notify();
    return appt;
  }

  updateAppointmentPayment(apptId, newMethod) {
    const appt = this.state.appointments.find(a => a.id === apptId);
    if (!appt) return;

    // Remove existing transaction tied to this appointment if any
    this.state.transactions = this.state.transactions.filter(t => t.apptId !== apptId);

    appt.paymentMethod = newMethod;
    appt.status = newMethod === 'bekliyor' ? 'pending' : 'done';

    if (newMethod === 'nakit' || newMethod === 'kart') {
      const now = new Date();
      const nowTime = `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`;
      this.state.transactions.unshift({
        id: 't_' + Date.now(),
        apptId: appt.id,
        date: getTodayISO(0),
        time: nowTime,
        type: 'in',
        method: newMethod,
        title: appt.customerName,
        subtitle: `${newMethod === 'kart' ? 'Kart' : 'Nakit'} · ${appt.service}`,
        amount: appt.price
      });
    }
    this.notify();
  }

  deleteAppointment(apptId) {
    this.state.appointments = this.state.appointments.filter(a => a.id !== apptId);
    this.state.transactions = this.state.transactions.filter(t => t.apptId !== apptId);
    this.notify();
  }

  addTransaction({ type, method = 'nakit', title, subtitle, amount, date }) {
    const now = new Date();
    const time = `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`;
    const tx = {
      id: 't_' + Date.now(),
      date: date || getTodayISO(0),
      time,
      type, // 'in' | 'out'
      method,
      title,
      subtitle: subtitle || (type === 'in' ? 'Nakit · Tahsilat' : 'Gider'),
      amount: Number(amount) || 0
    };
    this.state.transactions.unshift(tx);
    this.notify();
    return tx;
  }

  addVeresiyeDebt(customerName, amount, note = 'Veresiye', phone = '') {
    const cust = this.ensureCustomer(customerName, phone);
    cust.oldDebt = (Number(cust.oldDebt) || 0) + (Number(amount) || 0);
    this.notify();
    return cust;
  }

  collectCustomerDebt(customerName, amount, method = 'nakit') {
    const cust = this.getCustomer(customerName);
    let remainingToPay = Number(amount) || 0;
    const paidTotal = remainingToPay;

    // First pay off veresiye appointments
    for (const a of this.state.appointments) {
      if (remainingToPay <= 0) break;
      if (a.customerName.toLowerCase() === customerName.toLowerCase() && a.paymentMethod === 'veresiye') {
        if (remainingToPay >= a.price) {
          remainingToPay -= a.price;
          a.paymentMethod = method;
          a.status = 'done';
        } else {
          const unpaid = a.price - remainingToPay;
          a.paymentMethod = method;
          a.status = 'done';
          if (cust) cust.oldDebt = (cust.oldDebt || 0) + unpaid;
          remainingToPay = 0;
        }
      }
    }

    // Then pay off oldDebt
    if (cust && remainingToPay > 0) {
      cust.oldDebt = Math.max(0, (cust.oldDebt || 0) - remainingToPay);
    }

    this.addTransaction({
      type: 'in',
      method,
      title: `${cust ? cust.name : customerName}`,
      subtitle: `${method === 'kart' ? 'Kart' : 'Nakit'} · Veresiye Tahsilatı`,
      amount: paidTotal
    });
  }

  addStaffAdvance(staffName, amount, note = 'Avans') {
    let member = this.state.staff.find(s => s.name.toLowerCase().includes(staffName.toLowerCase()));
    if (!member) {
      member = this.state.staff.find(s => s.name === 'Çırak') || this.state.staff[this.state.staff.length - 1];
    }
    const amt = Number(amount) || 0;
    member.advances.push({
      id: 'adv_' + Date.now(),
      date: getTodayISO(0),
      amount: amt,
      note
    });
    this.addTransaction({
      type: 'out',
      method: 'nakit',
      title: `${member.name} Avans`,
      subtitle: `${member.name} · ${note}`,
      amount: amt
    });
  }

  addNote(text, reminderDate = '', reminderTime = '') {
    const clean = (text || '').trim();
    if (!clean) return null;
    if (!this.state.notes) this.state.notes = [];
    const now = new Date();
    const note = {
      id: 'n_' + Date.now(),
      text: clean,
      pinned: false,
      reminderDate: reminderDate || '',
      reminderTime: reminderTime || '',
      date: getTodayISO(0),
      time: `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`
    };
    this.state.notes.unshift(note);
    this.notify();
    return note;
  }

  toggleNotePin(noteId) {
    const n = (this.state.notes || []).find(x => x.id === noteId);
    if (!n) return;
    n.pinned = !n.pinned;
    this.notify();
  }

  deleteNote(noteId) {
    this.state.notes = (this.state.notes || []).filter(x => x.id !== noteId);
    this.notify();
  }
}

export const store = new Store();
