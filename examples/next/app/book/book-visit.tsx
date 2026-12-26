'use client';

import { useState } from 'react';

type Step = 'form' | 'confirm' | 'booked';

// The app's own code. It knows nothing about StepHook: the markers are all it needs.
export function BookVisit() {
  const [day, setDay] = useState('');
  const [service, setService] = useState('');
  const [step, setStep] = useState<Step>('form');

  return (
    <>
      <form data-stephook="visit-form" noValidate onSubmit={(event) => event.preventDefault()}>
        <label>
          Day
          <input
            data-stephook="day"
            placeholder="2027-03-01"
            value={day}
            onChange={(event) => setDay(event.target.value)}
          />
        </label>
        <label>
          Service
          <select
            data-stephook="service"
            value={service}
            onChange={(event) => setService(event.target.value)}
          >
            <option value="">Choose one</option>
            <option value="tyres">Tyres</option>
            <option value="service">Full service</option>
          </select>
        </label>
        <button type="button" data-stephook="review" onClick={() => setStep('confirm')}>
          Review
        </button>
      </form>

      {/* The person confirms with the site's own buttons. */}
      {step === 'confirm' && (
        <div data-stephook="visit-confirm">
          <p>
            Book {service} for {day}?
          </p>
          <button data-stephook="visit-confirm-approve" onClick={() => setStep('booked')}>
            Yes, book it
          </button>
          <button data-stephook="visit-confirm-decline" onClick={() => setStep('form')}>
            No
          </button>
        </div>
      )}
      {step === 'booked' && <p data-stephook="booked">Booked for {day}.</p>}
    </>
  );
}
