// NivasZone - Client Side Real-Time Form Validation
(() => {
  'use strict';

  document.addEventListener("DOMContentLoaded", () => {
    // 1. Apply Bootstrap custom validation & custom rules on all forms with class 'needs-validation'
    const forms = document.querySelectorAll('.needs-validation');

    Array.from(forms).forEach(form => {
      // Real-time input listener for instant feedback
      const inputs = form.querySelectorAll('input, select, textarea');
      inputs.forEach(input => {
        input.addEventListener('input', () => {
          validateField(input);
        });
        input.addEventListener('blur', () => {
          validateField(input);
        });
      });

      form.addEventListener('submit', event => {
        let isCustomValid = true;

        inputs.forEach(input => {
          if (!validateField(input)) {
            isCustomValid = false;
          }
        });

        if (!form.checkValidity() || !isCustomValid) {
          event.preventDefault();
          event.stopPropagation();
        }

        form.classList.add('was-validated');
      }, false);
    });

    // 2. Specific Field Validators
    function validateField(input) {
      const name = input.name;
      const val = input.value.trim();
      let isValid = true;
      let errorMsg = "";

      // Date validation (Check-out > Check-in)
      if (input.type === "date") {
        const form = input.closest('form');
        if (form) {
          const checkIn = form.querySelector('input[name="checkIn"]');
          const checkOut = form.querySelector('input[name="checkOut"]');

          if (checkIn && checkOut && checkIn.value && checkOut.value) {
            const inDate = new Date(checkIn.value);
            const outDate = new Date(checkOut.value);

            if (outDate <= inDate) {
              if (input === checkOut) {
                isValid = false;
                errorMsg = "Check-out must be after check-in date";
              }
            } else {
              checkOut.setCustomValidity("");
            }
          }
        }
      }

      // Guest Phone Validation (10 digits)
      if (name === "guestPhone" || name === "phone") {
        if (val && !/^[0-9]{10}$/.test(val)) {
          isValid = false;
          errorMsg = "Phone number must be exactly 10 digits";
        }
      }

      // Guest Email Validation
      if (input.type === "email" && val) {
        if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(val)) {
          isValid = false;
          errorMsg = "Please enter a valid email address";
        }
      }

      // Username Validation (min 3, max 30)
      if (name === "username" && val) {
        if (val.length < 3 || val.length > 30) {
          isValid = false;
          errorMsg = "Username must be between 3 and 30 characters";
        }
      }

      // Password Validation (min 6)
      if (name === "password" && val) {
        if (val.length < 6) {
          isValid = false;
          errorMsg = "Password must be at least 6 characters";
        }
      }

      // Card Number Validation (16 digits)
      if (name === "cardNumber" && val) {
        const cleanCard = val.replace(/\s+/g, '');
        if (!/^[0-9]{16}$/.test(cleanCard)) {
          isValid = false;
          errorMsg = "Card number must be 16 digits";
        }
      }

      // Price Validation (> 0)
      if (name === "listing[price]" && val) {
        if (parseFloat(val) <= 0) {
          isValid = false;
          errorMsg = "Price must be greater than 0";
        }
      }

      // Apply validity state to DOM
      if (!isValid) {
        input.setCustomValidity(errorMsg);
        let feedback = input.nextElementSibling;
        if (feedback && feedback.classList.contains('invalid-feedback')) {
          feedback.textContent = errorMsg;
        }
      } else {
        input.setCustomValidity("");
      }

      return isValid && input.checkValidity();
    }
  });
})();
