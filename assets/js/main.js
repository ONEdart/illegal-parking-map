/**
 * assets/js/main.js
 * Main JavaScript logic for Illegal Parking Map (index.html)
 * --------------------------------------------------------
 * Responsibilities:
 *  - Initialize Leaflet map dan base layers
 *  - Define custom marker icons dan clustering logic
 *  - Fetch dan render laporan dari Firestore secara real-time
 *  - Handle report detail modal (popup)
 *  - Implement filter controls (status, date range)
 *  - Manage sidebar legend toggle
 *  - Manage mobile navigation toggle
 *  - Geolocation (centering map + menandai lokasi Anda jika diizinkan)
 *  - Toast notification system
 *  - Utility functions (date formatting, capitalize, dll.)
 */

document.addEventListener('DOMContentLoaded', () => {
  'use strict';

  // 1) Pastikan Firebase & Firestore ter-load
  if (typeof firebase === 'undefined' || typeof firebase.firestore !== 'function') {
    console.error('Firebase SDK tidak terdeteksi. Pastikan firebase.js sudah di-load sebelum main.js.');
    return;
  }
  const db = firebase.firestore();

  // 2) State & Caches
  let map = null;                     // Instance Leaflet map
  const markersLayer = (typeof L !== 'undefined') ? L.layerGroup() : null;
  let clusterLayer = null;            // LayerGroup untuk clustering (jika plugin tersedia)
  const reportsData = {};             // Cache data Firestore per docId
  const markersById = {};             // Cache marker Leaflet per docId

  // State filter
  const filterState = {
    status: 'all',    // default: tampilkan semua ('all')
    startDate: null,  // Date object atau null
    endDate: null,    // Date object atau null
  };

  // 3) Buat Custom Icons (Leaflet) untuk status: unverified, approved, rejected
  let unverifiedIcon = null, approvedIcon = null, rejectedIcon = null;
  if (typeof L !== 'undefined') {
    // Icon untuk status "unverified" (warna merah)
    unverifiedIcon = new L.Icon({
      iconUrl: 'https://raw.githubusercontent.com/pointhi/leaflet-color-markers/master/img/marker-icon-red.png',
      shadowUrl: 'https://cdnjs.cloudflare.com/ajax/libs/leaflet/0.7.7/images/marker-shadow.png',
      iconSize: [25, 41],
      iconAnchor: [12, 41],
      popupAnchor: [1, -34],
      tooltipAnchor: [16, -28],
      shadowSize: [41, 41],
    });

    // Icon untuk status "approved" (warna hijau)
    approvedIcon = new L.Icon({
      iconUrl: 'https://raw.githubusercontent.com/pointhi/leaflet-color-markers/master/img/marker-icon-green.png',
      shadowUrl: 'https://cdnjs.cloudflare.com/ajax/libs/leaflet/0.7.7/images/marker-shadow.png',
      iconSize: [25, 41],
      iconAnchor: [12, 41],
      popupAnchor: [1, -34],
      tooltipAnchor: [16, -28],
      shadowSize: [41, 41],
    });

    // Icon untuk status "rejected" (warna abu-abu)
    rejectedIcon = new L.Icon({
      iconUrl: 'https://raw.githubusercontent.com/pointhi/leaflet-color-markers/master/img/marker-icon-grey.png',
      shadowUrl: 'https://cdnjs.cloudflare.com/ajax/libs/leaflet/0.7.7/images/marker-shadow.png',
      iconSize: [25, 41],
      iconAnchor: [12, 41],
      popupAnchor: [1, -34],
      tooltipAnchor: [16, -28],
      shadowSize: [41, 41],
    });
  }

  // 3.a) State global untuk marker user & circle akurasi
  let userMarker = null;
  let userCircle = null;

  // 4) Inisialisasi Leaflet Map (plus clustering jika tersedia)
  function initMap() {
    const mapContainer = document.getElementById('map');
    if (!mapContainer) {
      console.warn('Kontainer peta (#map) tidak ditemukan. Peta tidak diinisialisasi.');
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

    map = L.map('map', {
      center: [-6.2, 106.816666], // Default: Jakarta, jika user menolak lokasi
      zoom: 12,
      zoomControl: false,
    });

    // Zoom control di pojok kiri atas
    L.control.zoom({ position: 'topleft' }).addTo(map);

    // Base layer OpenStreetMap
    L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
      attribution: '&copy; <a href="https://www.openstreetmap.org/">OpenStreetMap</a> contributors',
      maxZoom: 19,
    }).addTo(map);

    // Jika plugin MarkerClusterGroup tersedia, gunakan clustering
    if (typeof L.markerClusterGroup === 'function') {
      clusterLayer = L.markerClusterGroup({
        spiderfyOnMaxZoom: false,
        showCoverageOnHover: false,
        maxClusterRadius: 40,
      });
      map.addLayer(clusterLayer);
    } else if (markersLayer) {
      map.addLayer(markersLayer);
    }

    // 4.a) Tambahkan custom control “Tampilkan Lokasi Saya”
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
          locateAndMarkUser();
        });

        return container;
      }
    });
    map.addControl(new LocateControl());

    // 4.b) Pusatkan ke lokasi user dan tampilkan marker + radius (sekali di awal)
    locateAndMarkUser();

    // 4.c) Jalankan listener data Firestore
    setupRealtimeListener();
  }

  // 4.a) Geolocation menggunakan navigator.geolocation
  function locateAndMarkUser() {
    if (!map || !navigator.geolocation) return;

    navigator.geolocation.getCurrentPosition(
      position => {
        const { latitude, longitude, accuracy } = position.coords;
        const latlng = L.latLng(latitude, longitude);

        // 1) Pusatkan peta ke lokasi user
        map.setView(latlng, 14);

        // 2) Hapus marker/circle lama (jika ada)
        if (userMarker) {
          map.removeLayer(userMarker);
          userMarker = null;
        }
        if (userCircle) {
          map.removeLayer(userCircle);
          userCircle = null;
        }

        // 3) Tambahkan marker biru kecil untuk user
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

        // 4) Tambahkan lingkaran radius (accuracy), jika tersedia
        if (typeof accuracy === 'number') {
          userCircle = L.circle(latlng, {
            radius: accuracy * 0.8, // tampilkan 80% dari radius akurasi
            color: '#3366ff',
            fillColor: '#3366ff',
            fillOpacity: 0.2,
            weight: 1,
          }).addTo(map);
        }

        // Tampilkan toast jika ada fungsi showToast
        if (typeof showToast === 'function') {
          showToast('Peta sudah dipusatkan ke lokasi Anda.', 'success');
        }
      },
      error => {
        // Tangani error geolocation
        let pesan;
        switch (error.code) {
          case 1: // PERMISSION_DENIED
            pesan = 'Anda menolak akses lokasi.';
            break;
          case 2: // POSITION_UNAVAILABLE
            pesan = 'Lokasi tidak tersedia saat ini.';
            break;
          case 3: // TIMEOUT
            pesan = 'Permintaan lokasi melebihi batas waktu.';
            break;
          default:
            pesan = 'Terjadi kesalahan saat mengambil lokasi.';
        }
        console.warn(pesan);
        if (typeof showToast === 'function') {
          showToast(pesan + ' Menampilkan lokasi default.', 'warning');
        }
        // Peta tetap di center default (Jakarta)
      },
      { enableHighAccuracy: true, timeout: 5000, maximumAge: 0 }
    );
  }

  // 6) Real-time Listener Firestore
  function setupRealtimeListener() {
    if (!db) return;

    db.collection('reports')
      .orderBy('createdAt', 'desc')
      .onSnapshot(
        snapshot => {
          snapshot.docChanges().forEach(change => {
            const doc = change.doc;
            const data = doc.data();
            const id = doc.id;

            if (change.type === 'added') {
              reportsData[id] = data;
              if (shouldDisplayReport(data)) {
                addMarker(id, data);
              }
            }
            if (change.type === 'modified') {
              reportsData[id] = data;
              updateMarker(id, data);
            }
            if (change.type === 'removed') {
              delete reportsData[id];
              removeMarker(id);
            }
          });
        },
        err => {
          console.error('Error fetching reports:', err);
          showToast('Gagal memuat data laporan.', 'danger');
        }
      );
  }

  // 7) Inisialisasi Filter Controls (status & tanggal)
  const filterForm = document.getElementById('filter-form');
  const filterStatusSelect = document.getElementById('filter-status');
  const filterStartDateInput = document.getElementById('filter-start-date');
  const filterEndDateInput = document.getElementById('filter-end-date');

  if (filterForm && filterStatusSelect && filterStartDateInput && filterEndDateInput) {
    filterForm.addEventListener('submit', e => {
      e.preventDefault();
      filterState.status = filterStatusSelect.value;
      filterState.startDate = filterStartDateInput.value ? new Date(filterStartDateInput.value) : null;
      filterState.endDate = filterEndDateInput.value ? new Date(filterEndDateInput.value) : null;
      applyFilters();
    });
  }

  /**
   * Mengecek apakah sebuah laporan harus tampil menurut filter:
   * - status='all' → tampilkan semua
   * - status='reported' (alias 'unverified')
   * - status='verified'
   * - status='rejected'
   * - Filter tanggal dibandingkan createdAt (Firestore Timestamp)
   */
  function shouldDisplayReport(report) {
    // 1) Filter status
    if (filterState.status !== 'all') {
      const s = (report.status || '').toLowerCase().trim();
      if (filterState.status === 'reported') {
        if (s !== 'unverified' && s !== 'reported') return false;
      } else if (filterState.status === 'verified') {
        if (s !== 'verified') return false;
      } else if (filterState.status === 'rejected') {
        if (s !== 'rejected') return false;
      }
    }

    // 2) Filter tanggal (createdAt berupa Firestore Timestamp)
    if (filterState.startDate || filterState.endDate) {
      const createdAt = (report.createdAt && typeof report.createdAt.toDate === 'function')
        ? report.createdAt.toDate()
        : null;
      if (createdAt) {
        if (filterState.startDate && createdAt < filterState.startDate) return false;
        if (filterState.endDate && createdAt > filterState.endDate) return false;
      }
    }

    return true;
  }

  function applyFilters() {
    Object.entries(reportsData).forEach(([id, rpt]) => {
      const mk = markersById[id];
      const show = shouldDisplayReport(rpt);
      if (mk && !show) {
        removeMarker(id);
      } else if (!mk && show) {
        addMarker(id, rpt);
      }
      // Jika mk ada dan show tetap true → biarkan
    });
  }

  // 8) Manajemen Marker Leaflet (add, update, remove)
  function addMarker(id, report) {
    if (!map || typeof L === 'undefined') return;

    const geo = report.location;
    if (!geo || typeof geo.latitude !== 'number' || typeof geo.longitude !== 'number') return;

    const lat = geo.latitude;
    const lng = geo.longitude;

    // 1) Normalisasi status: trim & lowercase
    const rawStatus = report.status
      ? report.status.toString().trim().toLowerCase()
      : 'unverified';

    // 2) Pilih ikon berdasarkan nilai rawStatus yang sudah dinormalisasi
    let iconChoice;
    switch (rawStatus) {
      case 'approved':
        iconChoice = approvedIcon;
        break;
      case 'rejected':
        iconChoice = rejectedIcon;
        break;
      case 'unverified':
      default:
        iconChoice = unverifiedIcon;
        break;
    }

    // 3) Buat marker dengan ikon terpilih
    const marker = L.marker([lat, lng], {
      icon: iconChoice,
      riseOnHover: true
    });

    marker.bindTooltip(`Status: ${capitalize(rawStatus)}`, {
      direction: 'top',
      offset: [0, -10],
      opacity: 0.8
    });
    marker.on('click', () => openReportModal(id));

    // 4) Masukkan marker ke clustering (jika ada) atau layerGroup biasa
    if (clusterLayer) {
      clusterLayer.addLayer(marker);
    } else if (markersLayer) {
      markersLayer.addLayer(marker);
    }

    markersById[id] = marker;
  }

  function updateMarker(id, updatedReport) {
    const marker = markersById[id];

    // Jika marker belum ada, tapi laporan baru memenuhi filter, tambahkan
    if (!marker) {
      if (shouldDisplayReport(updatedReport)) {
        addMarker(id, updatedReport);
      }
      return;
    }

    // Jika laporan sekarang tidak memenuhi filter, hapus marker
    if (!shouldDisplayReport(updatedReport)) {
      removeMarker(id);
      return;
    }

    // Normalisasi status baru
    const newStatus = updatedReport.status
      ? updatedReport.status.toString().trim().toLowerCase()
      : 'unverified';

    // Tentukan ikon yang diinginkan berdasarkan newStatus
    let desiredIcon;
    switch (newStatus) {
      case 'approved':
        desiredIcon = approvedIcon;
        break;
      case 'rejected':
        desiredIcon = rejectedIcon;
        break;
      case 'unverified':
      default:
        desiredIcon = unverifiedIcon;
        break;
    }

    // Bandingkan currentIconUrl dan desiredIcon; jika berbeda, ganti
    const currentIconUrl = marker.options.icon.options.iconUrl;
    if (desiredIcon.options.iconUrl !== currentIconUrl) {
      marker.setIcon(desiredIcon);
    }

    // Update tooltip jika status berubah
    marker.setTooltipContent(`Status: ${capitalize(newStatus)}`);
  }

  function removeMarker(id) {
    const mk = markersById[id];
    if (!mk) return;

    if (clusterLayer) {
      clusterLayer.removeLayer(mk);
    } else if (markersLayer) {
      markersLayer.removeLayer(mk);
    }
    delete markersById[id];
  }

  // 9) Modal Detail Laporan
  const reportModal       = document.getElementById('report-modal');
  const modalCloseBtn     = document.getElementById('report-modal-close');
  const modalTitle        = document.getElementById('modal-title');
  const modalDescription  = document.getElementById('modal-description');
  const modalStatus       = document.getElementById('modal-status');
  const modalDate         = document.getElementById('modal-date');
  const modalPhoto        = document.getElementById('modal-photo');

  function openReportModal(id) {
    const rpt = reportsData[id];
    if (!rpt) {
      showToast('Data laporan tidak ditemukan.', 'warning');
      return;
    }
    if (modalTitle) modalTitle.textContent = `Report #${id}`;
    if (modalDescription) modalDescription.textContent = rpt.description || '—';
    if (modalStatus) modalStatus.textContent = capitalize((rpt.status || 'unverified').toLowerCase());
    if (modalDate && rpt.createdAt && typeof rpt.createdAt.toDate === 'function') {
      modalDate.textContent = formatDate(rpt.createdAt.toDate());
    }
    if (modalPhoto) {
      if (rpt.photoURL) {
        modalPhoto.src = rpt.photoURL;
        modalPhoto.alt = `Foto laporan ${id}`;
        if (modalPhoto.parentElement) modalPhoto.parentElement.style.display = 'block';
      } else if (modalPhoto.parentElement) {
        modalPhoto.parentElement.style.display = 'none';
      }
    }
    if (reportModal) reportModal.classList.add('open');
  }

  function closeReportModal() {
    if (reportModal) reportModal.classList.remove('open');
  }
  if (modalCloseBtn) {
    modalCloseBtn.addEventListener('click', closeReportModal);
  }
  if (reportModal) {
    reportModal.addEventListener('click', evt => {
      if (evt.target === reportModal) closeReportModal();
    });
  }

  // 10) Sidebar Legend Toggle
  const legendToggleBtn = document.getElementById('legend-toggle');
  const legendCloseBtn  = document.getElementById('legend-close');
  const sidebarLegend   = document.getElementById('sidebar-legend');

  if (legendToggleBtn && sidebarLegend) {
    legendToggleBtn.addEventListener('click', e => {
      e.preventDefault();
      sidebarLegend.classList.add('open');
    });
  }
  if (legendCloseBtn && sidebarLegend) {
    legendCloseBtn.addEventListener('click', () => sidebarLegend.classList.remove('open'));
  }
  if (sidebarLegend) {
    sidebarLegend.addEventListener('click', e => {
      if (e.target === sidebarLegend) sidebarLegend.classList.remove('open');
    });
  }

  // 11) Mobile Navigation Toggle
  const navToggleBtn = document.getElementById('nav-toggle');
  const mainNav      = document.querySelector('.main-nav');

  if (navToggleBtn && mainNav) {
    navToggleBtn.addEventListener('click', () => mainNav.classList.toggle('open'));
    mainNav.querySelectorAll('.nav-link').forEach(lnk => {
      lnk.addEventListener('click', () => {
        if (mainNav.classList.contains('open')) {
          mainNav.classList.remove('open');
        }
      });
    });
  }

  // 12) Toast Notification System
  const toastContainerEl = document.getElementById('toast-container');
  const toastMessageEl   = document.getElementById('toast-text');
  const toastCloseBtnEl  = document.getElementById('toast-close');
  let toastTimeoutId = null;

  function showToast(msg, type = 'info', duration = 3000) {
    if (!toastContainerEl || !toastContainerEl.querySelector('.toast')) return;

    toastMessageEl.textContent = msg;
    const toastEl = toastContainerEl.querySelector('.toast');

    let bgColor;
    switch (type) {
      case 'success':
        bgColor = 'var(--success-color)';
        break;
      case 'warning':
        bgColor = 'var(--warning-color)';
        break;
      case 'danger':
        bgColor = 'var(--danger-color)';
        break;
      default:
        bgColor = 'var(--primary-color)';
    }
    toastEl.style.backgroundColor = bgColor;
    toastContainerEl.classList.add('open');

    clearTimeout(toastTimeoutId);
    toastTimeoutId = setTimeout(() => {
      hideToast();
    }, duration);
  }

  function hideToast() {
    if (!toastContainerEl) return;
    toastContainerEl.classList.remove('open');
  }
  if (toastCloseBtnEl) {
    toastCloseBtnEl.addEventListener('click', hideToast);
  }

  // 13) Utility: capitalize & formatDate
  function capitalize(str) {
    if (typeof str !== 'string' || !str.length) return str;
    return str.charAt(0).toUpperCase() + str.slice(1);
  }

  function formatDate(dt) {
    if (!(dt instanceof Date)) return '';
    return dt.toLocaleDateString('id-ID', {
      year: 'numeric',
      month: 'long',
      day: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    });
  }

  // 14) Jalankan Inisialisasi & Listener
  initMap();
});
