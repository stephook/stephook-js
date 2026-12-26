const form = document.querySelector('#booking');
const day = document.querySelector('#day');
const service = document.querySelector('#service');
const details = document.querySelector('#details');
const message = document.querySelector('#message');

const questions = {
  tyres: `<label for="size">Tyre size</label>
    <input id="size" type="text" />`,
  'full-service': `<label for="mileage">Mileage</label>
    <input id="mileage" type="number" min="0" />`,
};

service.addEventListener('change', () => {
  details.innerHTML = questions[service.value] ?? '';
  message.textContent = '';
});

form.addEventListener('submit', (event) => {
  event.preventDefault();
  const detail = details.querySelector('input');
  if (!day.value || !service.value || !detail.value) {
    message.textContent = 'Fill in every field.';
    return;
  }
  message.textContent = `Booked: ${service.selectedOptions[0].text} on ${day.value}`;
});
