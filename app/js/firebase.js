import { initializeApp } from 'https://www.gstatic.com/firebasejs/10.14.1/firebase-app.js';
import {
  getAuth,
  createUserWithEmailAndPassword,
  signInWithEmailAndPassword,
  sendPasswordResetEmail,
  signOut,
  onAuthStateChanged
} from 'https://www.gstatic.com/firebasejs/10.14.1/firebase-auth.js';
import {
  getFirestore,
  doc,
  setDoc,
  getDoc,
  onSnapshot
} from 'https://www.gstatic.com/firebasejs/10.14.1/firebase-firestore.js';

const firebaseConfig = {
  apiKey: "AIzaSyCh5dnC4lh-Jbbxrtvmo6C_MaMLnnnQF0o",
  authDomain: "barvo-31eed.firebaseapp.com",
  projectId: "barvo-31eed",
  storageBucket: "barvo-31eed.firebasestorage.app",
  messagingSenderId: "938739355017",
  appId: "1:938739355017:web:554c81d97c959a780c6558"
};

const app = initializeApp(firebaseConfig);
const auth = getAuth(app);
auth.languageCode = 'tr';
const db = getFirestore(app);

export async function fbSignUp(email, password) {
  return createUserWithEmailAndPassword(auth, email, password);
}

export async function fbSignIn(email, password) {
  return signInWithEmailAndPassword(auth, email, password);
}

export async function fbResetPassword(email) {
  return sendPasswordResetEmail(auth, email);
}

export async function fbSignOut() {
  return signOut(auth);
}

export function fbOnAuthChange(callback) {
  return onAuthStateChanged(auth, callback);
}

export async function fbSaveUserState(uid, stateObj) {
  if (!uid) return;
  try {
    await setDoc(doc(db, 'salons', uid), {
      state: stateObj,
      updatedAt: Date.now()
    }, { merge: true });
  } catch (e) {
    console.warn('Cloud save failed:', e);
  }
}

export async function fbClaimSession(uid, sessionId) {
  if (!uid || !sessionId) return;
  try {
    await setDoc(doc(db, 'salons', uid), {
      activeSessionId: sessionId,
      updatedAt: Date.now()
    }, { merge: true });
  } catch (e) {
    console.warn('Session claim failed:', e);
  }
}

export function fbWatchSalonDoc(uid, callback) {
  if (!uid) return () => {};
  return onSnapshot(doc(db, 'salons', uid), (snap) => {
    if (snap.exists()) callback(snap.data());
  }, (e) => {
    console.warn('Salon watch error:', e);
  });
}

export async function fbRegisterSalonCode(code, ownerUid, shopName) {
  if (!code || !ownerUid) return;
  try {
    await setDoc(doc(db, 'salonCodes', code.toUpperCase()), {
      ownerUid,
      shopName: shopName || 'BARVO Salon',
      updatedAt: Date.now()
    }, { merge: true });
  } catch (e) {
    console.warn('Salon code register failed:', e);
  }
}

export async function fbLookupSalonCode(code) {
  if (!code) return null;
  try {
    const snap = await getDoc(doc(db, 'salonCodes', code.trim().toUpperCase()));
    if (snap.exists()) return snap.data();
  } catch (e) {
    console.warn('Salon code lookup failed:', e);
  }
  return null;
}

export async function fbLoadUserState(uid) {
  if (!uid) return null;
  try {
    const snap = await getDoc(doc(db, 'salons', uid));
    if (snap.exists() && snap.data()?.state) {
      return snap.data().state;
    }
  } catch (e) {
    console.warn('Cloud load failed:', e);
  }
  return null;
}
