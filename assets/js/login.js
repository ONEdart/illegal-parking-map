(() => {
  // Element references
  const form = document.getElementById('login-form');
  const emailInput = document.getElementById('login-email');
  const passwordInput = document.getElementById('login-password');
  const errorP = document.getElementById('login-error');
  const submitBtn = form.querySelector('.submit-btn');

  /**
   * Shows an error message under the form.
   * @param {string} message
   */
  function showError(message) {
    errorP.textContent = message;
    errorP.classList.remove('hidden');
  }

  /**
   * Hides the error message.
   */
  function hideError() {
    errorP.textContent = '';
    errorP.classList.add('hidden');
  }

  /**
   * Disables form inputs and button to prevent multiple submissions.
   */
  function disableForm() {
    emailInput.disabled = true;
    passwordInput.disabled = true;
    submitBtn.disabled = true;
    submitBtn.textContent = 'Logging In...';
  }

  /**
   * Re-enables form inputs and button after processing.
   */
  function enableForm() {
    emailInput.disabled = false;
    passwordInput.disabled = false;
    submitBtn.disabled = false;
    submitBtn.textContent = 'Log In';
  }

  /**
   * Validates email and password fields are non-empty.
   * @returns {string|null} - error message or null if valid
   */
  function validateInputs() {
    const email = emailInput.value.trim();
    const password = passwordInput.value;

    if (!email) {
      return 'Email is required.';
    }
    if (!password) {
      return 'Password is required.';
    }
    return null;
  }

  /**
   * Handles form submission: attempts Firebase Auth sign-in.
   */
  async function handleFormSubmit(event) {
    event.preventDefault();
    hideError();

    const validationError = validateInputs();
    if (validationError) {
      showError(validationError);
      return;
    }

    disableForm();

    const email = emailInput.value.trim();
    const password = passwordInput.value;

    try {
      await firebase.auth().signInWithEmailAndPassword(email, password);
      // Successful login: redirect to admin dashboard
      window.location.href = 'admin.html';
    } catch (err) {
      // Handle common auth errors
      switch (err.code) {
        case 'auth/invalid-email':
          showError('The email address is not valid.');
          break;
        case 'auth/user-disabled':
          showError('This account has been disabled. Contact the administrator.');
          break;
        case 'auth/user-not-found':
          showError('No account found with this email.');
          break;
        case 'auth/wrong-password':
          showError('Incorrect password. Please try again.');
          break;
        default:
          showError('Login failed. ' + err.message);
      }
      enableForm();
    }
  }

  /**
   * Initializes listeners and checks auth state.
   */
  function init() {
    // Clear error when user modifies inputs
    emailInput.addEventListener('input', hideError);
    passwordInput.addEventListener('input', hideError);

    // Form submit handler
    form.addEventListener('submit', handleFormSubmit);

    // If already logged in, redirect immediately
    firebase.auth().onAuthStateChanged(user => {
      if (user) {
        window.location.href = 'admin.html';
      }
    });
  }

  document.addEventListener('DOMContentLoaded', init);
})();
