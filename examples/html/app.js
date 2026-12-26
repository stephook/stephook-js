// The page's own code. It knows nothing about StepHook: the markers in index.html are all it needs.
const form = document.querySelector('[data-stephook="visit-form"]');

// Each key is written out where its button is made, so `stephook register` and `check` find it.
const button = (label) => {
  const element = document.createElement('button');
  element.textContent = label;
  return element;
};

document.querySelector('[data-stephook="review"]').addEventListener('click', () => {
  if (document.querySelector('[data-stephook="visit-confirm"]')) return;
  const day = document.querySelector('[data-stephook="day"]').value;
  const service = document.querySelector('[data-stephook="service"]').value;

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
