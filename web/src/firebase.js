import { initializeApp } from "firebase/app";
import {
  getAuth,
  browserLocalPersistence,
  setPersistence,
  onAuthStateChanged,
  signOut,
  createUserWithEmailAndPassword,
  signInWithEmailAndPassword,
} from "firebase/auth";
import { getFirestore } from "firebase/firestore";
import { getFunctions, httpsCallable } from "firebase/functions";

/** Firebase config for news-e6cbb */
const firebaseConfig = {
  apiKey: "AIzaSyB0gthCRqwY82DwKM47I5fLRvZHAZdeDnI",
  authDomain: "news-e6cbb.firebaseapp.com",
  projectId: "news-e6cbb",
  storageBucket: "news-e6cbb.appspot.com", // correct bucket
  messagingSenderId: "144201479645",
  appId: "1:144201479645:web:7ba80f695b9058d78d7234",
};

export const app = initializeApp(firebaseConfig);

// Firestore
export const db = getFirestore(app);

// Auth (sticky login across refresh)
export const auth = getAuth(app);
setPersistence(auth, browserLocalPersistence).catch(() => {});
export { onAuthStateChanged };

/** Email + Password helpers */
export async function signUp(email, password) {
  return createUserWithEmailAndPassword(auth, email, password);
}
export async function signIn(email, password) {
  return signInWithEmailAndPassword(auth, email, password);
}
export const signOutNow = () => signOut(auth);

/** Cloud Functions (match deploy region) */
export const functions = getFunctions(app, "europe-west2");

/** Callable helpers */
export const addTxFromArticle = httpsCallable(
  functions,
  "createTransactionFromArticle"
);
export const refreshContactsForTransaction = httpsCallable(
  functions,
  "refreshContactsForTransaction"
);

// Optional emulator
// import { connectFunctionsEmulator } from "firebase/functions";
// if (location.hostname === "localhost") {
//   connectFunctionsEmulator(functions, "localhost", 5001);
// }
