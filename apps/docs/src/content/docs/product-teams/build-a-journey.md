---
title: Build a journey
description: Put a task on your site into steps an agent can follow, check it, and get it ready to publish.
sidebar:
  order: 4
---

A journey is one task on your site, such as getting a quote, written as the steps a person takes.
You build it in the dashboard from the [elements](/product-teams/elements/) your developers marked.
Nothing about a journey lives in your site's code, so you can change one without a release.

Open a site and choose **Journeys**.

![A journey open on its Edit tab, with its title, what it does and its first step](../../../assets/dashboard/edit.png)

## Start a journey

Choose **New journey** at the top of the page:

1. Give it a **title** for your team, such as "Get a quote". Agents never see it.
2. Check the **ID**. StepHook suggests one from the title. Results are kept under it, so it cannot
   change once the journey is published.
3. Pick **what it does** from the list, choosing the closest match.
4. Choose **Add journey**. The editor opens.

## Add the steps

A step is one element and what happens to it. Under **Add a step**, type to find the element,
pick what happens, and choose **Add step**. Add them in the order a person does them.

| What happens | Use it when                                                      |
| ------------ | ---------------------------------------------------------------- |
| Fill in      | A value is typed into a field                                    |
| Choose from  | One option is picked from a list, a select or a group of buttons |
| Click        | A button or link is pressed                                      |
| Wait for     | The next part of the page takes a moment to appear               |
| Confirm with | The person must approve, on your site's own control              |
| Read         | A value on the page, such as a price, is given back to the agent |

Use **Up** and **Down** to reorder a step, **Copy** to repeat it and **Remove** to take it out.
All of it works from the keyboard.

### How long a step waits

Each step waits for its element before it counts as stuck. Leave **Wait at most, in seconds**
empty to use the default: 30 seconds for most steps and 5 minutes for a confirmation, which waits
for a person. Set a longer wait for a page that is slow to load.

## Branches

Some tasks go two ways. A returning customer may skip a page that a new one fills in. A
**branch** waits until one of several elements is on the page and runs the steps for that case.

1. Under **Add a step**, pick the element that marks the first case, choose **Branch on it**,
   and choose **Add step**.
2. Inside the branch, add the steps for that case. Each case has its own **Add a step to this
   case**, and its steps have the same **Up**, **Down**, **Copy** and **Remove** as any other.
3. Choose **Add a case** for each other way the page can go, and pick the element that marks it
   under **When this is on the page**.

If two cases' elements appear at once, the first case wins, so put the most specific case first.
Move a whole case with its **Up** and **Down**. After a case's steps, the journey goes on with the
step after the branch.

Steps inside a branch are numbered by place: step 3.2.1 is the first step of the second case of
step 3. Every step name must be different across the whole journey, branches included.

A value asked for inside a branch is never required, because an agent can't know in advance which
case the page will take.

### An element that is not registered yet

You can type a key your developers have not marked yet. When you save, StepHook adds it to
**Elements** as added by hand. Each step shows the attribute to send them, with a **Copy**
button:

```html
data-stephook-key="promo-code"
```

### An element that repeats

For an element that marks the rows of a list, a step also asks **which one**. Give the row's
public ID, the one your developers put in `data-stephook-value`.

## Describe each value

**Fill in** and **Choose from** steps take a value from the agent. For each one, say:

- **What the value is**: text, a number, a date, an email address or one of a list.
- **Whether an agent must give it.**
- **Its limits**: the shortest and longest text, the smallest and largest number, or the choices.
- **What an agent reads about it.** Be specific: "The driver's five-digit ZIP code" works better
  than "ZIP".

The **argument name** is the name an agent gives the value under. Leave it empty to use the
element's key.

### Let your site fill a field in

Your site may already know a value, such as the signed-in customer's phone number. Then nobody has
to ask for it, and it doesn't travel in a link. Your developers set it as a
[variable](/sdk/variables/), and you pick it here.

1. On a **Fill in** or **Choose from** step, set **Where does it come from?** to **Your site, from a
   variable**.
2. Under **Variable**, pick a name your developers registered, such as `phone`. You can also type one
   they haven't set yet: saving adds it to [Elements](/product-teams/elements/#variables), where you
   copy the line of code to send them.

StepHook knows only the variable's name. The value stays on your page.

**If your site has no value, the customer fills the field in.** A value in a link is left out then
too. The same happens when the value breaks one of the step's limits.

Tick **Let the link change this** when the customer may want something else this time, such as
delivery to the office. The link's or the agent's value is then used, and your site's when there is
none. Leave it off for everything else. Anyone can write a link, and your page would show it among
the customer's real details. **Check** warns when it is ticked in a journey that pays, or that
changes or cancels an account.

The customer can still edit the field on the page. A value that must be right, such as an account
number, is for your server to check.

Fields are filled in order, and a link waits at one that is empty. Put the steps that use a variable
last where the page allows it.

If the editor says your site runs an SDK that doesn't know variables, ask a developer to update it
before you publish. Until then links can still set the field.

## Catalogs

A link to a journey can name the exact thing to pick, such as one service, only when that step
takes its ID from a catalog. A catalog is a page of your site that lists those things, such as
your services page, where each row carries the same element key and its own public ID.

To add one, open **Catalogs** and choose **New catalog**. Give it:

- **An ID**, such as `services`. Journeys name the catalog by it, so it can't change.
- **Its page**: a path on your site, starting with `/`, such as `/services`. Where an agent
  supplies a word to look for, put a name in braces, as in `/search?q={q}`.
- **Its row element**: the key every row carries.

The page shows the two attributes to hand your developers for each row. The value is the row's
public ID, such as the slug in its URL. It is never an internal database ID and never anything
about a person.

Then, in a **Choose from** step, pick the catalog under **Takes its ID from**. The agent gives
the public ID of a row, and the option with that ID is picked. The words an option shows are
never matched. **Check** reports a step whose catalog is missing, and a catalog a journey uses
can't be deleted until the journey changes.

## Confirmations

A **Confirm with** step names your site's own confirmation control. The person approves there:
StepHook shows nothing of its own on your page. Say how your control confirms: a plain approval, a
passkey, or somewhere else such as an email.

An agent can never skip a confirmation, and a link stops at the first one.

A confirmation is part of completing the journey unless you untick **The journey is not complete
without it**, for one the task can finish without. The journey's **Settings** tab can say the same
for each confirmation, and the setting wins: the step then says what the setting is.

## Say where it starts and ends

Under **Start and end**, pick the element that is on the page when the task begins. Then say how
StepHook knows the task worked:

- **This element is on the page**: one that appears only when it is done, such as the result
  panel.
- **Your site answers a request**: the request your page makes when the task worked, such as
  `/api/quotes`. Narrow it with a method and a status, and check a field of the answer if you
  need to, such as `policyNumber` being there.

This is how your results tell whether journeys worked. The end only checks the outcome: it never
stops a journey early.

With a request, StepHook reads the answer in the visitor's browser. Nothing of it leaves the page
except the fields you list under **Fields to send to your results**. Never list one that holds
personal details.

## Describe the action for agents

The **action name** and **action description** are the only words of yours an agent reads. It
uses them to decide when this journey is the right one, so describe what the journey does in your
customer's words.

Tick a way in under **Offer it to agents through** to offer the journey as an action. With none
ticked it is not offered.

A journey offered by **Link** also needs a **Start page**: the path an agent's link
opens, such as `/quote`. **Check** reports a link journey without one, and one that changes
something, such as an order or a cancellation, without a confirmation, because a link always
stops at the first confirmation.

Set a **Start page** for a journey offered through **WebMCP** too. Agents then see the action only on
that page, and until a run they started is over. Without one they see it on every page of your site,
also where it can't start.

## Save and check

**Save** keeps your work in the draft. A draft can be unfinished, and nothing in it reaches agents.

**Check** tells you what would stop a publish. Each problem is shown on the step and field it is
about, and the summary at the top links to each step. Fix them and check again until the journey
passes.

If someone else saved the same journey while you were editing, StepHook tells you and your edit
stays on the page. Choose **Keep mine** to save yours over theirs, or **Keep theirs** to drop
yours.

## Delete a journey

**Delete journey** takes it out of the draft. A journey that is live stays live for agents until
your next publish.

## What your developer needs to do

- [Mark each element](/sdk/markers/) your steps use and run `npx stephook register`. An element not marked
  yet shows its attribute, ready to copy.
- For a catalog, put the row's key and its public ID on each row.
- [Install the SDK](/get-started/install/), once. After that, a new journey on marked elements needs no
  change to the site.

## Who can do what

| Role          | Can                                    |
| ------------- | -------------------------------------- |
| Viewer        | See every journey and its steps        |
| Editor, admin | Also add, change, check and delete one |
