// Delningsknappar i sektionen "Hjälp en liten artist"
document.addEventListener('DOMContentLoaded', () => {
  const SPOTIFY_URL = 'https://open.spotify.com/artist/35x1x7RZaz5GPlIS4axyCd';
  const MESSAGE = 'Hej! Den här killen skriver riktigt bra barnmusik, jag tänkte på dig :)';
  const FULL_TEXT = MESSAGE + ' ' + SPOTIFY_URL;

  const nativeButton = document.getElementById('share-native');
  const messageButton = document.getElementById('share-copy');
  const preview = document.getElementById('share-preview');
  const hint = document.getElementById('share-hint');

  if (preview) preview.textContent = FULL_TEXT;

  const flash = (element, message) => {
    const label = element.querySelector('span:last-child') || element;
    const original = label.dataset.original || label.textContent;
    label.dataset.original = original;
    label.textContent = message;
    window.clearTimeout(Number(element.dataset.timer));
    element.dataset.timer = String(window.setTimeout(() => {
      label.textContent = original;
    }, 2500));
  };

  const copyText = async () => {
    if (navigator.clipboard && navigator.clipboard.writeText) {
      try {
        await navigator.clipboard.writeText(FULL_TEXT);
        return true;
      } catch (error) {
        // faller igenom till reservlösningen
      }
    }
    try {
      const helper = document.createElement('textarea');
      helper.value = FULL_TEXT;
      helper.setAttribute('readonly', '');
      helper.style.position = 'fixed';
      helper.style.opacity = '0';
      document.body.appendChild(helper);
      helper.select();
      const copied = document.execCommand('copy');
      document.body.removeChild(helper);
      return copied;
    } catch (error) {
      return false;
    }
  };

  const selectMessage = () => {
    if (!preview || !window.getSelection || !document.createRange) return;
    const range = document.createRange();
    range.selectNodeContents(preview);
    const selection = window.getSelection();
    selection.removeAllRanges();
    selection.addRange(range);
  };

  if (nativeButton && navigator.share) {
    nativeButton.hidden = false;
    nativeButton.addEventListener('click', async () => {
      try {
        await navigator.share({ title: 'Glitterdalen', text: MESSAGE, url: SPOTIFY_URL });
      } catch (error) {
        if (error && error.name === 'AbortError') return;
        if (await copyText()) flash(nativeButton, 'Texten är kopierad');
      }
    });
  }

  if (messageButton && hint) {
    messageButton.addEventListener('click', async () => {
      if (await copyText()) {
        flash(hint, 'Kopierat');
      } else {
        selectMessage();
        flash(hint, 'Markerat — kopiera själv');
      }
    });
  }
});

// Nyhetsbrevet: öppnas bara när besökaren själv klickar på en nyhetsbrevslänk
document.addEventListener('DOMContentLoaded', () => {
  const modal = document.getElementById('newsletter-modal');
  if (!modal) return;

  const modalContent = modal.querySelector('.newsletter-modal__content');
  const closeButton = modal.querySelector('.newsletter-modal__close');
  const form = modal.querySelector('[data-signup-form]');
  const emailInput = form ? form.querySelector('[data-email-input]') : null;
  const submitButton = form ? form.querySelector('button[type="submit"]') : null;
  const successMessage = document.getElementById('success');
  const closeSuccessButton = document.querySelector('.close-success');
  let lastOpener = null;

  const openModal = (opener) => {
    lastOpener = opener || null;
    modal.classList.remove('hidden');
    document.body.classList.add('modal-open');
    if (emailInput) {
      emailInput.focus();
    } else if (modalContent) {
      modalContent.focus();
    }
  };

  const closeModal = () => {
    modal.classList.add('hidden');
    document.body.classList.remove('modal-open');
    if (lastOpener) lastOpener.focus();
  };

  document.querySelectorAll('[data-newsletter-open]').forEach((button) => {
    button.addEventListener('click', (event) => {
      event.preventDefault();
      openModal(button);
    });
  });

  if (location.hash === '#nyhetsbrev') openModal();

  if (closeButton) closeButton.addEventListener('click', closeModal);
  modal.addEventListener('click', (event) => {
    if (event.target === modal) closeModal();
  });
  document.addEventListener('keydown', (event) => {
    if (event.key !== 'Escape') return;
    if (!modal.classList.contains('hidden')) closeModal();
    else if (successMessage && !successMessage.classList.contains('hidden')) closeSuccess();
  });

  const parseMailerLiteResponse = async (response) => {
    const text = await response.text();
    try {
      return JSON.parse(text);
    } catch (error) {
      const match = text.match(/\{.*\}/s);
      if (match) {
        try {
          return JSON.parse(match[0]);
        } catch (innerError) {
          // faller igenom
        }
      }
      return { success: /success/i.test(text) };
    }
  };

  const closeSuccess = () => {
    if (!successMessage) return;
    successMessage.classList.add('hidden');
    if (emailInput) emailInput.value = '';
    if (lastOpener) lastOpener.focus();
  };

  if (closeSuccessButton) closeSuccessButton.addEventListener('click', closeSuccess);

  if (form && emailInput && submitButton) {
    form.addEventListener('submit', async (event) => {
      event.preventDefault();
      submitButton.disabled = true;
      submitButton.setAttribute('aria-busy', 'true');

      const formData = new URLSearchParams({
        'fields[email]': emailInput.value,
        'ml-submit': '1'
      });

      try {
        const response = await fetch(form.action, {
          method: 'POST',
          headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
          body: formData
        });
        if (!response.ok) throw new Error(`MailerLite returned status ${response.status}`);
        const result = await parseMailerLiteResponse(response);
        if (!result || !result.success) throw new Error('Unexpected response from MailerLite.');

        modal.classList.add('hidden');
        document.body.classList.remove('modal-open');
        if (successMessage) {
          successMessage.classList.remove('hidden');
          successMessage.focus();
        }
      } catch (error) {
        console.error('Signup failed:', error);
        alert('Något gick fel. Försök igen eller kontakta oss på info@glitterdalen.se.');
      } finally {
        submitButton.disabled = false;
        submitButton.removeAttribute('aria-busy');
      }
    });
  }
});
