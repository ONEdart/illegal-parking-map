const firebaseConfig = {
  apiKey: "AIzaSyB-RlpYwbi8mFjprEt3WAVzcNl7iWKfzIk",
  authDomain: "illegal-parking-map.firebaseapp.com",
  projectId: "illegal-parking-map",
  storageBucket: "illegal-parking-map.firebasestorage.app",
  messagingSenderId: "94405857883",
  appId: "1:94405857883:web:7a8c998fee05f72e0fa57e",
  measurementId: "G-XM242ZVHGE"
};

firebase.initializeApp(firebaseConfig);

const auth = firebase.auth();
const firestore = firebase.firestore();
const storage = firebase.storage();
