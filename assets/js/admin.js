/**
 * assets/js/admin.js
 *
 * Admin dashboard (tabel-only) untuk Illegal Parking Map.
 * - Guards route: redirect ke login.html bila tidak authenticated.
 * - Mengambil data Firestore `reports` secara real-time.
 * - Merender setiap laporan sebagai baris tabel (<tr>).
 * - Menyediakan tombol Approve / Reject / Delete.
 * - Logout dan toast-notification.
 *
 * Prerequisites di admin.html:
 *   - <table class="admin-table">…<tbody id="reports-table-body"></tbody>…</table>
 *   - <button id="logout-btn" class="btn btn-secondary logout-btn">Logout</button>
 *   - <div id="toast-container" class="toast-container"></div>
 *   - Firebase “compat” SDK (app/auth/firestore/storage) sudah di-load.
 *   - firebase.js sudah di-load sebelum admin.js.
 */

(() => {
  // ===============================
  // 1. Firebase & Firestore References
  // ===============================
  const auth = firebase.auth();
  const firestore = firebase.firestore();
  const storage = firebase.storage();
  const REPORTS_COLLECTION = 'reports';

  // ===============================
  // 2. HTML Element References
  // ===============================
  let logoutBtn;
  let toastContainer;
  let reportsTableBody;
  let filterForm, filterStatusSelect, filterKeywordInput;

  // ===============================
  // 3. Utility: Toast Notifications
  // ===============================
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

    const closeBtn = document.createElement('button');
    closeBtn.classList.add('toast-close');
    closeBtn.setAttribute('aria-label', 'Close Toast');
    closeBtn.innerHTML = '&times;';
    closeBtn.addEventListener('click', () => {
      if (toastContainer.contains(toast)) {
        toastContainer.removeChild(toast);
      }
    });
    toast.appendChild(closeBtn);

    toastContainer.appendChild(toast);
    setTimeout(() => {
      if (toastContainer.contains(toast)) {
        toastContainer.removeChild(toast);
      }
    }, duration);
  }

  // ===============================
  // 4. Utility: Date Formatting
  // ===============================
  function formatTimestamp(timestamp) {
    if (!timestamp) return '';
    const date = timestamp.toDate();
    return date.toLocaleString('en-GB', {
      day: '2-digit',
      month: 'short',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    });
  }

  // ===============================
  // 5. Auth Guard & Logout
  // ===============================
  function setupAuthGuard() {
    auth.onAuthStateChanged((user) => {
      if (!user) {
        window.location.href = 'login.html';
      }
    });
  }

  function setupLogout() {
    if (!logoutBtn) return;
    logoutBtn.addEventListener('click', async () => {
      try {
        await auth.signOut();
        window.location.href = 'login.html';
      } catch (err) {
        console.error('Error signing out:', err);
        showToast('Logout gagal.', 'error');
      }
    });
  }

  // ===============================
  // 6. Render Single Report as <tr>
  // ===============================
  function createReportTableRow(doc) {
    const data = doc.data();
    const reportId = doc.id;
    const {
      description = '',
      location = null,
      status = '',
      createdAt = null,
      photoURL = '',
    } = data;

    const tr = document.createElement('tr');
    tr.setAttribute('data-id', reportId);

    // 1) Kolom ID
    const tdId = document.createElement('td');
    tdId.textContent = reportId;
    tr.appendChild(tdId);

    // 2) Kolom Deskripsi
    const tdDesc = document.createElement('td');
    tdDesc.textContent = description;
    tr.appendChild(tdDesc);

    // 3) Kolom Status
    const tdStatus = document.createElement('td');
    tdStatus.textContent = status.charAt(0).toUpperCase() + status.slice(1);
    tr.appendChild(tdStatus);

    // 4) Kolom Tanggal Lapor
    const tdDate = document.createElement('td');
    tdDate.textContent = formatTimestamp(createdAt);
    tr.appendChild(tdDate);

    // 5) Kolom Foto (thumbnail / link)
    const tdPhoto = document.createElement('td');
    if (photoURL) {
      const img = document.createElement('img');
      img.src = photoURL;
      img.alt = 'Photo';
      img.style.width = '80px';
      img.style.maxHeight = '60px';
      tdPhoto.appendChild(img);
    } else {
      tdPhoto.textContent = '-';
    }
    tr.appendChild(tdPhoto);

    // 6) Kolom Lokasi (Lat, Lng)
    const tdLoc = document.createElement('td');
    if (location && location.latitude != null && location.longitude != null) {
      tdLoc.textContent = `${location.latitude.toFixed(6)}, ${location.longitude.toFixed(6)}`;
    } else {
      tdLoc.textContent = '-';
    }
    tr.appendChild(tdLoc);

    // 7) Kolom Actions (Approve / Reject / Delete)
    const tdActions = document.createElement('td');
    tdActions.style.whiteSpace = 'nowrap';

    // Approve button
    const approveBtn = document.createElement('button');
    approveBtn.classList.add('btn', 'btn-success', 'btn-sm');
    approveBtn.textContent = 'Approve';
    approveBtn.disabled = (status === 'approved');
    approveBtn.style.marginRight = '0.5rem';
    approveBtn.addEventListener('click', () => updateReportStatus(reportId, 'approved'));
    tdActions.appendChild(approveBtn);

    // Reject button
    const rejectBtn = document.createElement('button');
    rejectBtn.classList.add('btn', 'btn-danger', 'btn-sm');
    rejectBtn.textContent = 'Reject';
    rejectBtn.disabled = (status === 'rejected');
    rejectBtn.style.marginRight = '0.5rem';
    rejectBtn.addEventListener('click', () => updateReportStatus(reportId, 'rejected'));
    tdActions.appendChild(rejectBtn);

    // Delete button
    const deleteBtn = document.createElement('button');
    deleteBtn.classList.add('btn', 'btn-secondary', 'btn-sm');
    deleteBtn.textContent = 'Delete';
    deleteBtn.addEventListener('click', () => deleteReport(reportId, photoURL));
    tdActions.appendChild(deleteBtn);

    tr.appendChild(tdActions);

    return tr;
  }

  // ===============================
  // 7. Update Report Status (Approve/Reject)
  // ===============================
  async function updateReportStatus(reportId, newStatus) {
    try {
      await firestore.collection(REPORTS_COLLECTION).doc(reportId).update({ status: newStatus });
      showToast(`Status laporan ${reportId} diubah menjadi “${newStatus}”.`, 'success');
    } catch (err) {
      console.error('Error updating status:', err);
      showToast(`Gagal mengubah status ${reportId}.`, 'error');
    }
  }

  // ===============================
  // 8. Delete Report (bersama Foto di Storage)
  // ===============================
  async function deleteReport(reportId, photoURL) {
    if (!confirm(`Hapus laporan ${reportId}? Tindakan ini tidak dapat dibatalkan.`)) {
      return;
    }
    try {
      if (photoURL) {
        const storageRef = storage.refFromURL(photoURL);
        await storageRef.delete();
      }
      await firestore.collection(REPORTS_COLLECTION).doc(reportId).delete();
      showToast(`Laporan ${reportId} berhasil dihapus.`, 'success');
    } catch (err) {
      console.error('Error deleting report:', err);
      showToast(`Gagal menghapus laporan ${reportId}.`, 'error');
    }
  }

  // ===============================
  // 9. Real‐Time Listener + Filtering
  // ===============================
  function subscribeAndRender() {
    // Build Firestore query based on filter form (jika ada)
    let queryRef = firestore.collection(REPORTS_COLLECTION).orderBy('createdAt', 'desc');

    // Bila filter by status dipilih bukan “all”
    if (filterStatusSelect && filterStatusSelect.value !== 'all') {
      queryRef = queryRef.where('status', '==', filterStatusSelect.value);
    }

    // Jika keyword diisi, cari di field description (kurang sempurna karena Firestore tidak bisa full‐text search)
    // Sebagai kompromi: ambil semua dulu, lalu filter di client side
    queryRef.onSnapshot((snapshot) => {
      // Bersihkan tabel
      reportsTableBody.innerHTML = '';

      snapshot.forEach((doc) => {
        const data = doc.data();
        // Client‐side keyword filtering
        if (filterKeywordInput && filterKeywordInput.value.trim() !== '') {
          const keyword = filterKeywordInput.value.trim().toLowerCase();
          if (!String(data.description || '').toLowerCase().includes(keyword)) {
            return; // lewati baris ini
          }
        }
        const row = createReportTableRow(doc);
        reportsTableBody.appendChild(row);
      });
    }, (err) => {
      console.error('Error listening to reports:', err);
      showToast('Gagal memuat data laporan.', 'error');
    });
  }

  // ===============================
  // 10. Initialization on DOMContentLoaded
  // ===============================
  function init() {
    // Assign elemen‐elemen
    logoutBtn = document.getElementById('logout-btn');
    toastContainer = document.getElementById('toast-container');
    reportsTableBody = document.getElementById('reports-table-body');

    // Filter form dan komponennya (jika ada)
    filterForm = document.getElementById('admin-filter-form');
    filterStatusSelect = document.getElementById('admin-filter-status');
    filterKeywordInput = document.getElementById('admin-search-keyword');

    // Siapkan auth guard + logout
    setupAuthGuard();
    setupLogout();

    // Jika ada form filter, pasang event listener
    if (filterForm) {
      filterForm.addEventListener('submit', (e) => {
        e.preventDefault();
        // Saat filter berubah, ulang subscribe
        subscribeAndRender();
      });
    }

    // Jalankan subscribe + render untuk pertama kali
    subscribeAndRender();

    // Delegasi untuk close button toast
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
  }

  document.addEventListener('DOMContentLoaded', init);
})();
