/**
 * contribute.js
 *
 * Powers the "Contribute a New Illegal Parking Report" page.
 * - Initializes the Leaflet map
 * - Handles map clicks to select coordinates
 * - Manages image preview, validation, and removal
 * - Validates form fields (description, coordinates, photo)
 * - Submits reports to Firestore + Storage, with offline fallback
 * - Shows toast notifications for feedback
 * - Toggles legend sidebar and mobile navigation
 *
 * Prerequisites:
 * - firebase-app-compat.js, firebase-firestore-compat.js, firebase-auth-compat.js, firebase-storage-compat.js
 * - firebase.initializeApp(...) called in firebase.js
 * - Leaflet CSS & JS included before this script
 */

(() => {
  'use strict';

  // ===============================
  // 1) Constants & Configuration
  // ===============================

  // Firebase references (asumsi initializeApp sudah dijalankan di firebase.js)
  const firestore = (typeof firebase !== 'undefined' && firebase.firestore) ? firebase.firestore() : null;
  const storage   = (typeof firebase !== 'undefined' && firebase.storage)   ? firebase.storage()   : null;

  // Firestore collection name
  const REPORTS_COLLECTION = 'reports';

  // LocalStorage key untuk offline-stored reports
  const OFFLINE_REPORTS_KEY = 'offlineReports';

  // Validation constraints
  const MAX_PHOTO_SIZE_BYTES     = 5 * 1024 * 1024; // 5 MB
  const ALLOWED_PHOTO_TYPES      = ['image/jpeg', 'image/png'];
  const MIN_DESCRIPTION_LENGTH   = 10;
  const MAX_DESCRIPTION_LENGTH   = 500;

  // Map configuration
  const DEFAULT_CENTER = [-6.2, 106.816666]; // Jakarta coordinates
  const DEFAULT_ZOOM   = 13;

  // ===============================
  // 2) HTML Element References (akan di-assign di init)
  // ===============================
  let map = null;
  let currentMarker = null;

  let latInput               = null;
  let lngInput               = null;
  let descriptionInput       = null;
  let photoInput             = null;
  let photoPreviewContainer  = null;
  let previewImg             = null;
  let removePhotoBtn         = null;

  let form       = null;
  let submitBtn  = null;
  let toastContainer = null;

  let legendSidebar   = null;
  let legendToggleBtn = null;
  let legendCloseBtn  = null;

  let navToggleBtn = null;
  let mainNavLinks = null;
  let mainNav      = null;

  // State global untuk marker lokasi user
  let userMarker = null;
  let userCircle = null;

  // ===============================
  // 3) Utility Functions
  // ===============================

  /**
   * Menampilkan toast notification.
   */
  function showToast(message, type = 'info', duration = 4000) {
    if (!toastContainer) return;
    const toast = document.createElement('div');
    toast.classList.add('toast', `toast-${type}`);
    toast.setAttribute('role', 'alert');
    toast.setAttribute('aria-live', 'assertive');
    toast.setAttribute('aria-atomic', 'true');

    const textP = document.createElement('p');
    textP.textContent = message;
    toast.appendChild(textP);

    const btnClose = document.createElement('button');
    btnClose.classList.add('toast-close');
    btnClose.setAttribute('aria-label', 'Close Toast');
    btnClose.innerHTML = '&times;';
    btnClose.addEventListener('click', () => {
      if (toastContainer.contains(toast)) {
        toastContainer.removeChild(toast);
      }
    });
    toast.appendChild(btnClose);

    toastContainer.appendChild(toast);

    setTimeout(() => {
      if (toastContainer.contains(toast)) {
        toastContainer.removeChild(toast);
      }
    }, duration);
  }

  /**
   * Simpan laporan ke localStorage jika offline.
   */
  function saveOfflineReport(payload) {
    try {
      const existing = JSON.parse(localStorage.getItem(OFFLINE_REPORTS_KEY)) || [];
      existing.push(payload);
      localStorage.setItem(OFFLINE_REPORTS_KEY, JSON.stringify(existing));
    } catch {
      // Jika localStorage penuh/ga tersedia, abaikan
    }
  }

  /**
   * Mengirim ulang laporan yang disimpan offline ketika kembali online.
   */
  async function syncOfflineReports() {
    let offlineReports;
    try {
      offlineReports = JSON.parse(localStorage.getItem(OFFLINE_REPORTS_KEY)) || [];
    } catch {
      offlineReports = [];
    }
    if (!offlineReports.length) return;

    const remaining = [];
    for (const payload of offlineReports) {
      try {
        await submitReportToFirebase(payload, { offlineSync: true });
      } catch {
        remaining.push(payload);
      }
    }
    try {
      localStorage.setItem(OFFLINE_REPORTS_KEY, JSON.stringify(remaining));
    } catch {
      // Abaikan jika gagal menulis ulang
    }

    if (!remaining.length) {
      showToast('Semua laporan offline berhasil disinkronisasi.', 'success');
    } else {
      showToast(
        `${remaining.length} laporan masih belum terkirim. Akan dicoba lagi nanti.`,
        'warning'
      );
    }
  }

  /**
   * Validasi input deskripsi.
   * @returns {string|null} error message atau null jika valid.
   */
  function validateDescription() {
    if (!descriptionInput) return 'Field deskripsi tidak ditemukan.';
    const val = descriptionInput.value.trim();
    if (val.length < MIN_DESCRIPTION_LENGTH) {
      return `Deskripsi minimal ${MIN_DESCRIPTION_LENGTH} karakter.`;
    }
    if (val.length > MAX_DESCRIPTION_LENGTH) {
      return `Deskripsi maksimal ${MAX_DESCRIPTION_LENGTH} karakter.`;
    }
    return null;
  }

  /**
   * Validasi file foto sebelum di-preview atau di-upload.
   * @returns {string|null} error message atau null jika valid.
   */
  function validatePhotoFile() {
    if (!photoInput) return null;
    const file = photoInput.files[0];
    if (!file) return null;
    if (!ALLOWED_PHOTO_TYPES.includes(file.type)) {
      return 'Foto harus berupa JPEG atau PNG.';
    }
    if (file.size > MAX_PHOTO_SIZE_BYTES) {
      return 'Ukuran foto tidak boleh lebih dari 5 MB.';
    }
    return null;
  }

  /**
   * Validasi bahwa koordinat sudah dipilih.
   * @returns {string|null} error message atau null jika valid.
   */
  function validateCoordinates() {
    if (!latInput || !lngInput) return 'Input koordinat tidak ditemukan.';
    if (!latInput.value || !lngInput.value) {
      return 'Silakan pilih lokasi (klik peta atau tombol lokasi).';
    }
    return null;
  }

  /**
   * Reset semua field form + hapus marker & preview foto.
   */
  function resetForm() {
    if (!form) return;
    form.reset();
    if (currentMarker && map) {
      map.removeLayer(currentMarker);
      currentMarker = null;
    }
    if (userMarker) {
      map.removeLayer(userMarker);
      userMarker = null;
    }
    if (userCircle) {
      map.removeLayer(userCircle);
      userCircle = null;
    }
    if (latInput) latInput.value = '';
    if (lngInput) lngInput.value = '';
    hidePhotoPreview();
  }

  /**
   * Tampilkan preview gambar.
   * @param {File} file
   */
  function showPhotoPreview(file) {
    if (!previewImg || !photoPreviewContainer) return;
    const reader = new FileReader();
    reader.onload = (e) => {
      previewImg.src = e.target.result;
      photoPreviewContainer.classList.remove('hidden');
    };
    reader.readAsDataURL(file);
  }

  /**
   * Sembunyikan preview foto dan clear input file.
   */
  function hidePhotoPreview() {
    if (previewImg) previewImg.src = '';
    if (photoPreviewContainer) photoPreviewContainer.classList.add('hidden');
    if (photoInput) photoInput.value = '';
  }

  /**
   * Upload foto ke Firebase Storage, kembalikan URL.
   * @param {File} file
   * @param {string} reportId
   * @returns {Promise<string>}
   */
  function uploadPhoto(file, reportId) {
    return new Promise((resolve, reject) => {
      if (!storage) {
        return reject(new Error('Firebase Storage tidak terinisialisasi.'));
      }
      const storageRef = storage.ref(`report_photos/${reportId}/${file.name}`);
      const uploadTask = storageRef.put(file);

      uploadTask.on(
        'state_changed',
        (snapshot) => {
          // Optional: tampilkan progres di console
          const percent = (snapshot.bytesTransferred / snapshot.totalBytes) * 100;
          console.log(`Uploading photo: ${percent.toFixed(2)}%`);
        },
        (err) => reject(err),
        async () => {
          try {
            const url = await uploadTask.snapshot.ref.getDownloadURL();
            resolve(url);
          } catch (e) {
            reject(e);
          }
        }
      );
    });
  }

  /**
   * Submit payload laporan ke Firestore dan Storage (jika ada foto).
   * @param {Object} payload
   * @param {{ offlineSync?: boolean }} options
   */
  async function submitReportToFirebase(payload, options = {}) {
    if (!firestore) throw new Error('Firestore tidak terinisialisasi.');
    const { description, latitude, longitude, timestamp, photoFile } = payload;
    const reportRef = firestore.collection(REPORTS_COLLECTION).doc();
    const reportId  = reportRef.id;

    let photoURL = null;
    if (photoFile) {
      photoURL = await uploadPhoto(photoFile, reportId);
    }

    const reportData = {
      description,
      location: new firebase.firestore.GeoPoint(latitude, longitude),
      status: 'unverified',
      createdAt: timestamp,
      ...(photoURL ? { photoURL } : {})
    };

    await reportRef.set(reportData);
  }

  // ===============================
  // 4) Initialization & Event Listeners
  // ===============================

  document.addEventListener('DOMContentLoaded', () => {
    // Assign elemen‐elemen HTML
    latInput               = document.getElementById('location-lat');
    lngInput               = document.getElementById('location-lng');
    descriptionInput       = document.getElementById('report-description');
    photoInput             = document.getElementById('report-photo');
    photoPreviewContainer  = document.getElementById('photo-preview');
    previewImg             = document.getElementById('preview-img');
    removePhotoBtn         = document.getElementById('remove-photo');

    form      = document.getElementById('contribute-form');
    submitBtn = form ? form.querySelector('.submit-btn') : null;

    toastContainer = document.getElementById('toast-container');

    legendSidebar   = document.getElementById('sidebar-legend');
    legendToggleBtn = document.getElementById('legend-toggle');
    legendCloseBtn  = document.getElementById('legend-close');

    navToggleBtn = document.getElementById('nav-toggle');
    mainNav      = document.querySelector('.main-nav');
    mainNavLinks = document.querySelectorAll('.main-nav .nav-link');

    // 1) Inisialisasi Leaflet map (dengan tombol lokasi)
    initMap();

    // 2) Photo selection + preview
    if (photoInput) {
      photoInput.addEventListener('change', () => {
        const file = photoInput.files[0];
        if (!file) {
          hidePhotoPreview();
          return;
        }
        const err = validatePhotoFile();
        if (err) {
          showToast(err, 'error');
          hidePhotoPreview();
          return;
        }
        showPhotoPreview(file);
      });
    }
    if (removePhotoBtn) {
      removePhotoBtn.addEventListener('click', hidePhotoPreview);
    }

    // 3) Form submit
    if (form && submitBtn) {
      form.addEventListener('submit', async (e) => {
        e.preventDefault();

        // Validasi deskripsi
        const descErr = validateDescription();
        if (descErr) {
          showToast(descErr, 'error');
          descriptionInput.focus();
          return;
        }

        // Validasi koordinat
        const coordErr = validateCoordinates();
        if (coordErr) {
          showToast(coordErr, 'error');
          return;
        }

        // Validasi foto
        const photoErr = validatePhotoFile();
        if (photoErr) {
          showToast(photoErr, 'error');
          photoInput.focus();
          return;
        }

        // Siapkan payload
        const payload = {
          description: descriptionInput.value.trim(),
          latitude: parseFloat(latInput.value),
          longitude: parseFloat(lngInput.value),
          timestamp: firebase.firestore.FieldValue.serverTimestamp(),
          photoFile: photoInput.files[0] || null,
        };

        // Nonaktifkan tombol submit
        submitBtn.disabled = true;
        submitBtn.textContent = 'Submitting...';

        try {
          if (!navigator.onLine) {
            saveOfflineReport(payload);
            showToast(
              'Anda offline. Laporan disimpan lokal dan akan dikirim saat online.',
              'warning'
            );
          } else {
            await submitReportToFirebase(payload);
            showToast('Laporan berhasil dikirim!', 'success');
          }
          resetForm();
        } catch (err) {
          console.error('Submission error:', err);
          // Jika bukan sync offline, simpan offline
          if (!err.message.includes('offlineSync')) {
            saveOfflineReport(payload);
            showToast(
              'Gagal mengirim laporan. Disimpan lokal dan akan dicoba lagi.',
              'error'
            );
          }
        } finally {
          submitBtn.disabled = false;
          submitBtn.textContent = 'Submit Report';
        }
      });
    }

    // 4) Close toast (delegation)
    if (toastContainer) {
      toastContainer.addEventListener('click', (e) => {
        if (e.target.classList.contains('toast-close')) {
          const toastEl = e.target.closest('.toast');
          if (toastEl && toastContainer.contains(toastEl)) {
            toastContainer.removeChild(toastEl);
          }
        }
      });
    }

    // 5) Sidebar Legend Toggle
    if (legendToggleBtn && legendSidebar) {
      legendToggleBtn.addEventListener('click', (e) => {
        e.preventDefault();
        legendSidebar.classList.toggle('open');
      });
    }
    if (legendCloseBtn && legendSidebar) {
      legendCloseBtn.addEventListener('click', () => {
        legendSidebar.classList.remove('open');
      });
    }

    // 6) Mobile Nav Toggle
    if (navToggleBtn && mainNav) {
      navToggleBtn.addEventListener('click', () => {
        mainNav.classList.toggle('open');
        const isOpen = mainNav.classList.contains('open');
        navToggleBtn.setAttribute('aria-expanded', isOpen.toString());
      });
      mainNavLinks.forEach((link) => {
        link.addEventListener('click', () => {
          if (mainNav.classList.contains('open')) {
            mainNav.classList.remove('open');
            navToggleBtn.setAttribute('aria-expanded', 'false');
          }
        });
      });
    }

    // 7) Connectivity listener → sync offline reports
    window.addEventListener('online', () => {
      showToast('Anda kembali online. Menyinkronisasi laporan offline…', 'info');
      syncOfflineReports();
    });

    // 8) Coba sync saat load jika online
    if (navigator.onLine) {
      syncOfflineReports();
    }
  });

  // -------------------------------
  // 5) initMap: Inisialisasi Leaflet (dengan tombol lokasi)
  // -------------------------------
  function initMap() {
    const mapContainer = document.getElementById('contribute-map');
    if (!mapContainer) {
      console.warn('Kontainer peta (#contribute-map) tidak ditemukan. Peta tidak diinisialisasi.');
      return;
    }
    if (typeof L === 'undefined') {
      console.error('Leaflet (L) tidak tersedia. Pastikan leaflet.js sudah di-load terlebih dahulu.');
      return;
    }
    if (map) {
      // Jangan inisialisasi ulang
      return;
    }

    // Buat peta dengan center dan zoom default
    map = L.map('contribute-map').setView(DEFAULT_CENTER, DEFAULT_ZOOM);

    // Tambahkan tile layer OpenStreetMap
    L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
      attribution: '&copy; <a href="https://www.openstreetmap.org/">OpenStreetMap</a> contributors',
      maxZoom: 19,
    }).addTo(map);

    // Popup instruksi sekali saja
    const instructions = L.popup({
      closeButton: false,
      autoClose: true,
      className: 'map-instructions-popup',
    })
      .setLatLng(DEFAULT_CENTER)
      .setContent('Klik peta untuk memilih lokasi parkir ilegal.')
      .openOn(map);

    // 5.a) Tambahkan tombol “Tampilkan Lokasi Saya” di pojok kiri atas
    const LocateControl = L.Control.extend({
      options: { position: 'topleft' },
      onAdd: function () {
        const container = L.DomUtil.create('div', 'leaflet-control-locate');
        container.innerHTML = '◎';
        container.title = 'Tampilkan Lokasi Saya';

        // Mencegah klik diteruskan ke map
        L.DomEvent.disableClickPropagation(container);
        L.DomEvent.disableScrollPropagation(container);

        L.DomEvent.on(container, 'click', e => {
          L.DomEvent.stopPropagation(e);
          L.DomEvent.preventDefault(e);
          locateAndMarkUser();  // Panggil fungsi geolokasi
        });

        return container;
      }
    });
    map.addControl(new LocateControl());

    // 5.b) Klik peta → buat/move marker, update input koordinat
    map.on('click', (e) => {
      const { lat, lng } = e.latlng;
      if (currentMarker) {
        currentMarker.setLatLng(e.latlng);
      } else {
        // Buat marker draggable
        currentMarker = L.marker(e.latlng, { draggable: true }).addTo(map);
        currentMarker.on('dragend', (ev) => {
          const newPos = ev.target.getLatLng();
          if (latInput) latInput.value = newPos.lat.toFixed(6);
          if (lngInput) lngInput.value = newPos.lng.toFixed(6);
        });
      }

      // Update input koordinat
      if (latInput) latInput.value = lat.toFixed(6);
      if (lngInput) lngInput.value = lng.toFixed(6);
    });
  }

  // -------------------------------
  // 6) Geolocation + marker user
  // -------------------------------
  function locateAndMarkUser() {
    if (!map || !navigator.geolocation) return;

    navigator.geolocation.getCurrentPosition(
      position => {
        const { latitude, longitude, accuracy } = position.coords;
        const latlng = L.latLng(latitude, longitude);

        // 1) Pusatkan peta ke lokasi user
        map.setView(latlng, 14);

        // 2) Hapus marker lokasi user lama (jika ada)
        if (userMarker) {
          map.removeLayer(userMarker);
          userMarker = null;
        }
        if (userCircle) {
          map.removeLayer(userCircle);
          userCircle = null;
        }

        // 3) Tambahkan marker biru untuk lokasi user
        const userIcon = L.icon({
          iconUrl: 'https://cdnjs.cloudflare.com/ajax/libs/leaflet/1.9.3/images/marker-icon.png',
          shadowUrl: 'https://cdnjs.cloudflare.com/ajax/libs/leaflet/1.9.3/images/marker-shadow.png',
          iconSize: [25, 41],
          iconAnchor: [12, 41],
          popupAnchor: [1, -34],
          shadowSize: [41, 41],
        });
        userMarker = L.marker(latlng, {
          icon: userIcon,
          clickable: false,
          riseOnHover: false
        }).addTo(map);
        userMarker.bindPopup('Lokasi Anda sekarang').openPopup();

        // 4) Tambahkan circle akurasi, jika tersedia
        if (typeof accuracy === 'number') {
          userCircle = L.circle(latlng, {
            radius: accuracy * 0.8, // 80% dari akurasi
            color: '#3366ff',
            fillColor: '#3366ff',
            fillOpacity: 0.2,
            weight: 1,
          }).addTo(map);
        }

        // 5) Update input koordinat form
        if (latInput) latInput.value = latitude.toFixed(6);
        if (lngInput) lngInput.value = longitude.toFixed(6);

        // 6) Tampilkan toast sukses
        if (typeof showToast === 'function') {
          showToast('Peta terpusat ke lokasi Anda.', 'success');
        }
      },
      error => {
        let pesan;
        switch (error.code) {
          case error.PERMISSION_DENIED:
            pesan = 'Anda menolak akses lokasi.';
            break;
          case error.POSITION_UNAVAILABLE:
            pesan = 'Lokasi tidak tersedia saat ini.';
            break;
          case error.TIMEOUT:
            pesan = 'Permintaan lokasi melebihi batas waktu.';
            break;
          default:
            pesan = 'Terjadi kesalahan saat mengambil lokasi.';
        }
        console.warn(pesan);
        if (typeof showToast === 'function') {
          showToast(pesan + ' Menampilkan lokasi default.', 'warning');
        }
        // Jika ditolak atau timeout, peta tetap di center default (Jakarta).
      },
      { enableHighAccuracy: true, timeout: 5000, maximumAge: 0 }
    );
  }

})();
