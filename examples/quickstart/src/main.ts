import './stephook';

// The page's own code. It knows nothing about StepHook.
const form = document.querySelector('form')!;
const booked = document.querySelector<HTMLElement>('main > p')!;

form.addEventListener('submit', (event) => {
  event.preventDefault();
  const day = form.querySelector('input')!.value;
  const service = form.querySelector('select')!.value;
  booked.textContent = `Booked: ${service} on ${day}.`;
  booked.hidden = false;
});
