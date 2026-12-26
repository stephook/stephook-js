# Book or change an appointment at the salon

Book a new appointment, or move one you already have.

This page describes tasks on salon.example. Each one is a prefilled link
that opens the right page with the details filled in. The person reviews
them and presses the button on the page. Opening a link changes nothing.

## Book a new appointment

The service id comes from the catalog at https://salon.example/services.
Each item there has data-stephook="service-row", and its id is in data-stephook-id.
Some pages name these data-stephook-key and data-stephook-value.

| Field   | Meaning                | Needed | Rules                  |
|---------|------------------------|--------|------------------------|
| service | The service to book    | yes    | an id from the catalog |
| date    | Day of the appointment | yes    | YYYY-MM-DD             |
| time    | Preferred start time   | no     | HH:MM, 24-hour         |

Link: https://salon.example/book#sh.journey=book&sh.service=<service>&sh.date=<date>
Optional: sh.time

## Change an existing appointment

| Field | Meaning                         | Needed | Rules        |
|-------|---------------------------------|--------|--------------|
| ref   | Booking reference \| from email | yes    | 6 characters |
| date  | New day                         | yes    | YYYY-MM-DD   |

Link: https://salon.example/manage#sh.journey=reschedule&sh.ref=<ref>&sh.date=<date>

## Links in general

Values use standard URL encoding; ( ) and ' are encoded as %28 %29 %27.
Add sh.via=<agent name> to say which assistant made the link.
Passwords, card numbers and one-time codes are never part of a link.
