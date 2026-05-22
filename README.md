# Illegal Parking Map

**Illegal Parking Map** is an interactive web application that allows users to:

- View reported illegal parking spots on a city map.
- Submit new illegal parking reports without requiring a login.
- Administrators can review, approve, reject, or delete reports through a dedicated dashboard.

This project uses **Leaflet** for map rendering, **Firebase** (Firestore, Storage, Authentication) for backend services, and vanilla JavaScript/HTML/CSS for the frontend interface.

---

## 🌐 Live Demo

You can try out the application live at:

[https://pakelcomedy.github.io/illegal-parking-map/](https://pakelcomedy.github.io/illegal-parking-map/)

---

## 📸 Screenshots

![Screenshot (266)](https://github.com/user-attachments/assets/416240d1-2e46-4e22-9ad1-6583230a80b9)
![Screenshot (267)](https://github.com/user-attachments/assets/f0dff224-a40c-443a-97db-442b44b3ab3e)
![Screenshot (268)](https://github.com/user-attachments/assets/db26d680-ef6f-4572-943c-cbc251833071)
![Screenshot (269)](https://github.com/user-attachments/assets/b0978f80-088f-40c0-a0ce-1741f11a380c)

---

## 🚀 Features

1. **Interactive Map**  
   - Displays markers for each reported illegal parking spot.  
   - Marker colors indicate status:  
     - Red = Unverified  
     - Green = Approved  
     - Gray = Rejected  
   - Clicking a marker opens a detail popup showing description, photo (if any), date, and status.

2. **Submit a New Report**  
   - Accessible on `pages/contribute.html` without login.  
   - Click the map to select coordinates or use the “Show My Location” button to autofill.  
   - Upload a photo (JPEG/PNG, max 5 MB) and enter a description (10–500 characters).  
   - If the user is offline, the report is stored locally and automatically synced once back online.

3. **Admin Dashboard**  
   - Accessible on `pages/admin.html` after logging in.  
   - Real-time table displays all reports: ID, description, status, timestamp, photo thumbnail, and coordinates.  
   - Buttons to “Approve”, “Reject”, or “Delete” each report.  
   - Filter by status or search by keyword in the description.

4. **Authentication & Security**  
   - Admin must log in (Firebase Authentication) to access `admin.html`.  
   - Client-side route guard redirects non-authenticated users to `login.html`.

5. **Toast Notifications**  
   - All major interactions (success, error, offline, sync events) show a toast message in the top-right corner.

6. **Responsive Design**  
   - Sidebar legend and mobile navigation adapt to various screen sizes.  
   - Layout adjusts for both desktop and mobile.

---

## 📂 Project Structure

```

illegal-parking-map/
├── index.html                  # Main page (view reports on a map)
├── pages/                      # Separate pages
│   ├── contribute.html         # Report submission page (no login)
│   ├── login.html              # Admin login page
│   └── admin.html              # Admin dashboard (requires login)
├── assets/                     # Static assets (CSS, JS, images, etc.)
│   ├── css/
│   │   ├── admin.css           # Styles specific to the admin dashboard
│   │   └── style.css           # Global styles (layout, toast, sidebar, etc.)
│   ├── images/
│   │   ├── screenshot-home.png
│   │   ├── screenshot-contribute.png
│   │   └── screenshot-admin.png
│   └── js/
│       ├── firebase.js         # Firebase initialization (API keys, project config)
│       ├── main.js             # Logic for the main page (index.html)
│       ├── contribute.js       # Logic for the contribute page (contribute.html)
│       └── admin.js            # Logic for the admin dashboard (admin.html)
├── .gitignore                  # Files/folders to ignore in Git
├── README.md                   # Project documentation (this file)
├── LICENSE                     # Open-source license (MIT)
└── firebase.json               # (Optional) Firebase Hosting configuration

````

---

## 📝 Installation & Setup

1. **Clone the Repository**  
```
   git clone https://github.com/pakelcomedy/illegal-parking-map.git
   cd illegal-parking-map
```

2. **Configure Firebase**

   * Create or use an existing Firebase project.
   * In the Firebase Console, enable **Authentication** (Email/Password) under “Sign-in method.”
   * Create a **Firestore** database (mode: “Start in test mode” or set rules as needed).
   * Enable **Storage** (configure rules to allow authenticated uploads or adjust as needed).
   * Copy your Firebase SDK configuration into `assets/js/firebase.js`:

  ```
     // assets/js/firebase.js
     // Replace with your Firebase project’s settings
     const firebaseConfig = {
       apiKey: "YOUR_API_KEY",
       authDomain: "YOUR_AUTH_DOMAIN",
       projectId: "YOUR_PROJECT_ID",
       storageBucket: "YOUR_STORAGE_BUCKET",
       messagingSenderId: "YOUR_SENDER_ID",
       appId: "YOUR_APP_ID"
     };
     firebase.initializeApp(firebaseConfig);
     ```
```

3. **Run a Local Web Server**
   Serve the files over HTTP (not directly via `file://`). For example, using Python:

```
   python -m http.server 8000
   ```

   Then open `http://localhost:8000/index.html` in your browser.

4. **Access Application Pages**

   * **Home**: `index.html`
   * **Contribute**: `pages/contribute.html`
   * **Login**: `pages/login.html`
   * **Admin**: `pages/admin.html` (login required)

---

## 🔐 Firebase Security Rules

### Firestore Rules

```
rules_version = '2';
service cloud.firestore {
  match /databases/{database}/documents {
    // Anyone can read reports
    match /reports/{reportId} {
      allow read: if true;
      // Anyone can create (no auth required)
      allow create: if true;
      // Only authenticated users (admins) can update or delete
      allow update, delete: if request.auth != null;
    }
  }
}
```

### Storage Rules

```
rules_version = '2';
service firebase.storage {
  match /b/{bucket}/o {
    match /report_photos/{reportId}/{allPaths=**} {
      // Only authenticated users can upload or delete
      allow write: if request.auth != null;
      // Public can read
      allow read: if true;
    }
  }
}
```

---

## 🔍 File Overview

### 1. `index.html` & `assets/js/main.js`

* **index.html**

  * Loads Leaflet CSS/JS and global styles (`assets/css/style.css`).
  * Contains `<div id="map"></div>` for the map, a filter form, a legend toggle, and a modal template for report details.
  * Navigation links to Contribute and Admin pages.

* **main.js**

  * Initializes Leaflet map centered on Jakarta by default.
  * Adds an OpenStreetMap tile layer.
  * Sets up a real-time Firestore listener:

```
    db.collection('reports')
      .orderBy('createdAt', 'desc')
      .onSnapshot(...)
```

  * Creates custom markers for each report, colored by status:

    * Red marker for unverified reports
    * Green marker for approved reports
    * Gray marker for rejected reports
  * Adds a “Show My Location” button (using browser geolocation).
  * Implements filter controls for status and date range.
  * Binds click events on markers to open a detail modal.
  * Displays toast notifications.

### 2. `pages/contribute.html` & `assets/js/contribute.js`

* **contribute.html**

  * Form fields:

    * Hidden text inputs for latitude (`#location-lat`) and longitude (`#location-lng`).
    * Textarea for description (`#report-description`).
    * File input for photo (`#report-photo`).
    * Photo preview container (`#photo-preview` with `<img id="preview-img">` and `<button id="remove-photo">Remove Photo</button>`).
  * `<div id="contribute-map"></div>` for the Leaflet map.
  * Buttons and containers for toast notifications and sidebar legend.

* **contribute.js**

  * Initializes Leaflet map in `#contribute-map`, centered on Jakarta by default.
  * Popup instructs: “Click on the map to select the location of the illegal parking spot.”
  * Map click event:

    * If no marker exists → create a draggable marker at clicked location.
    * If marker exists → move it to the clicked location.
    * Always update `latitude` and `longitude` form inputs to six decimal places.
  * Adds a “Show My Location” button in the top-left corner (custom Leaflet control):

    * Calls `navigator.geolocation.getCurrentPosition(...)`.
    * Centers map on user location, adds a blue marker and an accuracy circle, and fills form inputs.
  * Validates description length (10–500 chars).
  * Validates photo type (JPEG/PNG) and size (≤ 5 MB), then shows preview.
  * On form submit:

    * If offline: save payload (description, lat, lng, timestamp, file) to localStorage.
    * If online: upload photo (if any) to Firebase Storage, then write report document to Firestore.
    * Shows appropriate toast notifications on success/failure.
    * Resets form and removes markers/preview.

### 3. `pages/login.html`

* A simple login form (Email/Password) using Firebase Authentication.
* Redirects to `admin.html` upon successful login.

### 4. `pages/admin.html` & `assets/js/admin.js`

* **admin.html**

  * Checks authentication status on page load: if not authenticated → redirect to `login.html`.
  * Contains a table (`<table class="admin-table"><tbody id="reports-table-body"></tbody></table>`) to list all reports.
  * Filter form (status & keyword) above the table.
  * Logout button.

* **admin.js**

  * Sets up Firebase Auth listener:

```
    firebase.auth().onAuthStateChanged(user => {
      if (!user) window.location.href = 'login.html';
    });
```

  * Sets up a real-time Firestore listener:

```
    firestore.collection('reports')
      .orderBy('createdAt', 'desc')
      .onSnapshot(snapshot => { … });
```

  * Renders each report as a table row (`<tr>`), with columns:

    1. Report ID
    2. Description
    3. Status (capitalized)
    4. Reported At (formatted date)
    5. Photo (thumbnail or “–” if none)
    6. Coordinates (latitude, longitude)
    7. Actions:

       * **Approve** (button → update `status` to `"approved"`)
       * **Reject**  (button → update `status` to `"rejected"`)
       * **Delete**  (button → delete Firestore document + delete photo in Storage if exists)
  * Filter functionality:

    * Status filter uses Firestore `.where('status', '==', …)` if not “all”.
    * Keyword filter (client-side) matches description (lowercase substring).
  * Logout button calls `firebase.auth().signOut()` and redirects back to `login.html`.

---

## 🤝 Contributing

1. Fork this repository.
2. Create a new branch (`git checkout -b feature/XYZ`).
3. Make your changes and commit (`git commit -m "Add awesome feature"`).
4. Push to your branch (`git push origin feature/XYZ`).
5. Open a Pull Request describing your changes.

Contributions of any kind—bug fixes, new features, documentation improvements—are very welcome!

---

## 📦 Dependencies

* [Leaflet](https://leafletjs.com/) – version 1.9.x
* [Firebase Web SDK](https://firebase.google.com/docs/web/setup) – version 9.x compat libraries (App, Firestore, Auth, Storage)
* Vanilla JavaScript, HTML5, and CSS3 (no frontend framework)

---

## 📄 LICENSE

This project is licensed under the **LGPL-2.1 LICENSE**. See the [LICENSE](LICENSE) file for details.

---

Thank you for using **Illegal Parking Map**. Feel free to open issues or submit pull requests for improvements!
