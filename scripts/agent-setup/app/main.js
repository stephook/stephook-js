import { getCustomer, signIn, signOut } from './session.js';

const account = document.querySelector('#account');
const form = document.querySelector('#booking');
const day = document.querySelector('#day');
const service = document.querySelector('#service');
const details = document.querySelector('#details');
const phone = document.querySelector('#phone');
const message = document.querySelector('#message');

const questions = {
  tyres: `<label for="size">Tyre size</label>
    <input id="size" type="text" />`,
  'full-service': `<label for="mileage">Mileage</label>
    <input id="mileage" type="number" min="0" />`,
};

async function showAccount() {
  const customer = await getCustomer();
  account.innerHTML = customer
    ? `<p>Signed in as ${customer.name}</p><button type="button" data-out>Sign out</button>`
    : `<p>Not signed in</p>
      <button type="button" data-in="sam">Sign in as Sam Rivera</button>
      <button type="button" data-in="alex">Sign in as Alex Chen</button>`;
}

// Nobody needs a new page to sign in or out.
account.addEventListener('click', async ({ target }) => {
  if ('out' in target.dataset) await signOut();
  else if (target.dataset.in) await signIn(target.dataset.in);
  else return;
  form.reset();
  details.innerHTML = '';
  message.textContent = '';
  await showAccount();
});

service.addEventListener('change', () => {
  details.innerHTML = questions[service.value] ?? '';
  message.textContent = '';
});

form.addEventListener('submit', (event) => {
  event.preventDefault();
  const detail = details.querySelector('input');
  if (!day.value || !service.value || !detail.value || !phone.value) {
    message.textContent = 'Fill in every field.';
    return;
  }
  message.textContent = `Booked: ${service.selectedOptions[0].text} on ${day.value}`;
});

showAccount();
