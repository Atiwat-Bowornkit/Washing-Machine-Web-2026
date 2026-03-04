// Import the functions you need from the SDKs you need
import { initializeApp } from "firebase/app";
import { getFirestore } from "firebase/firestore";
// TODO: Add SDKs for Firebase products that you want to use
// https://firebase.google.com/docs/web/setup#available-libraries

// Your web app's Firebase configuration
const firebaseConfig = {
  apiKey: "AIzaSyAdnBsd17dr8ZzckKRkPZdBTjNOu9_dqTI",
  authDomain: "washing-machine-web.firebaseapp.com",
  projectId: "washing-machine-web",
  storageBucket: "washing-machine-web.firebasestorage.app",
  messagingSenderId: "460283264347",
  appId: "1:460283264347:web:c76917385f60dcf0eb2e7e"
};

// Initialize Firebase
const app = initializeApp(firebaseConfig);
const db = getFirestore(app);

export { db };