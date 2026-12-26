export function Quote({ plans }: { plans: { slug: string }[] }) {
  return (
    <form data-stephook="quote-form">
      <input data-stephook={'zip-code'} name="zip" />
      <ul>
        {plans.map((plan) => (
          <li key={plan.slug} data-stephook="plan" data-stephook-id={plan.slug}>
            {plan.slug}
          </li>
        ))}
      </ul>
      <button data-stephook={`continue`}>Continue</button>
      <span data-stephook={dynamicKey} />
      <span data-stephook={`row-${id}`} />
    </form>
  );
}
