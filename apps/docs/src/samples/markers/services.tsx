interface Service {
  slug: string;
  name: string;
}

export function BookingForm({ services }: { services: Service[] }) {
  return (
    <form data-stephook="booking-form">
      <input data-stephook="book-date" type="date" />
      <ul>
        {services.map((service) => (
          <li key={service.slug} data-stephook="service-row" data-stephook-id={service.slug}>
            {service.name}
          </li>
        ))}
      </ul>
    </form>
  );
}
