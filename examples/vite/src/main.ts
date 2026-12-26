import { stephook } from '@stephook/sdk/browser';

// The app's own code. It knows nothing about StepHook: the markers in index.html are all it needs.
const form = document.querySelector('[data-stephook="visit-form"]')!;
const field = (key: string) =>
  document.querySelector<HTMLInputElement | HTMLSelectElement>(`[data-stephook="${key}"]`)!;

// Each key is written out where its button is made, so `stephook register` and `check` find it.
const button = (label: string) => {
  const element = document.createElement('button');
  element.textContent = label;
  return element;
};

field('review').addEventListener('click', () => {
  if (document.querySelector('[data-stephook="visit-confirm"]')) return;
  const day = field('day').value;
  const service = field('service').value;

  // The person confirms with the site's own buttons.
  const dialog = document.createElement('div');
  dialog.dataset.stephook = 'visit-confirm';
  const question = document.createElement('p');
  question.textContent = `Book ${service} for ${day}?`;
  const approve = button('Yes, book it');
  approve.dataset.stephook = 'visit-confirm-approve';
  const decline = button('No');
  decline.dataset.stephook = 'visit-confirm-decline';
  dialog.append(question, approve, decline);
  form.after(dialog);

  approve.addEventListener('click', () => {
    dialog.remove();
    const done = document.createElement('p');
    done.dataset.stephook = 'booked';
    done.textContent = `Booked for ${day}.`;
    form.after(done);
  });
  decline.addEventListener('click', () => dialog.remove());
});

// StepHook. Tests build with `--mode test`, which also puts the SDK on `window` so that the
// Playwright helper can listen to it. A production build does not.
if (import.meta.env.MODE === 'test') {
  (window as unknown as { stephook: typeof stephook }).stephook = stephook;
}
const siteKey = import.meta.env.VITE_STEPHOOK_SITE_KEY as string | undefined;
stephook.init(siteKey ? { siteKey } : {});
