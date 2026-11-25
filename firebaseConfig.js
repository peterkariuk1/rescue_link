// Import the functions you need from the SDKs you need
import { initializeApp } from "firebase/app";
import { getAnalytics } from "firebase/analytics";
import { getFirestore } from "firebase/firestore";
import { getAuth } from "firebase/auth";
import { getFunctions } from "firebase/functions";
// TODO: Add SDKs for Firebase products that you want to use
// https://firebase.google.com/docs/web/setup#available-libraries

// Your web app's Firebase configuration
// For Firebase JS SDK v7.20.0 and later, measurementId is optional
const firebaseConfig = {
  apiKey: "AIzaSyDxke_Q0bBilrCK32q5PacRT9NX_qH6kJ0",
  authDomain: "rescuelink-fbb3a.firebaseapp.com",
  databaseURL: "https://rescuelink-fbb3a-default-rtdb.firebaseio.com",
  projectId: "rescuelink-fbb3a",
  storageBucket: "rescuelink-fbb3a.firebasestorage.app",
  messagingSenderId: "338166392101",
  appId: "1:338166392101:web:593b3049be743a3f6ee6cc",
  measurementId: "G-9J0GKLF3KV"
};

// Initialize Firebase
const app = initializeApp(firebaseConfig);
const analytics = getAnalytics(app);
const db = getFirestore(app);
const auth = getAuth(app);
const functions = getFunctions(app);

export { app, db, analytics, auth, functions };
