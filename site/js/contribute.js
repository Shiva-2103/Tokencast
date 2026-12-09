/* Tokencast: copy buttons on the "Add your machine" card. */
(function () {
  const card = document.getElementById('contribute');
  if (!card) return;
  card.addEventListener('click', e => {
    const b = e.target.closest('.copy'); if (!b) return;
    const text = document.getElementById(b.dataset.copy).textContent;
    const done = ok => { b.textContent = ok ? 'Copied' : 'Select it'; setTimeout(() => { b.textContent = 'Copy'; }, 1600); };
    try { navigator.clipboard.writeText(text).then(() => done(true), () => done(false)); } catch (err) { done(false); }
  });
})();
