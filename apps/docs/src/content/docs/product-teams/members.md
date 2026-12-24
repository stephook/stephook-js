---
title: Members and roles
description: Invite colleagues to your organization, choose what each may do, and remove someone who leaves.
sidebar:
  order: 10
---

An organization is your team in StepHook. Its members share its sites. Only an admin can see and
change who is in it, on the **Members** page of the dashboard.

![The Members page: three people with their roles, and the form to invite someone](../../../assets/dashboard/members.png)

## Roles

Each member has one role for the whole organization.

| Role       | What they can do                                                                          |
| ---------- | ----------------------------------------------------------------------------------------- |
| **Viewer** | Read everything. Change nothing.                                                          |
| **Editor** | Everything a viewer can, and change drafts, publish, roll back and switch journeys off.   |
| **Admin**  | Everything an editor can, and manage members, tokens, environments and a site's settings. |

Two rules always hold:

- An organization always has at least one admin. The only admin can't be removed or given another
  role until someone else is an admin.
- Nobody changes their own role. Ask another admin.

## Invite someone

1. Open **Members** and find **Invite someone**.
2. Enter their email address and choose a role.
3. Choose **Send invitation**.

They get an email that names you and your organization. They sign in to StepHook with that email
address, or sign up with it if they are new. The dashboard then shows the invitation, and they choose
**Join** or **Decline**. Nobody with a different address can use the invitation, even if the email is
forwarded.

An invitation lasts seven days. After that it is marked as run out and lets nobody in. Choose
**Send again** to give it another seven days, or **Cancel** to withdraw it. You can also change the
role of an invitation before it is accepted.

If the page says the email could not be sent, the invitation still stands. Tell the person to sign
in with that address and choose **Join**, or send it again later.

Everyone also has an organization of their own, or the one they were in before, and keeps it. After
joining, they are in yours, and they can move between the two with the organization switch at the top of the
dashboard.

## Change a role

Choose the new role in the member's row. It applies within five minutes, without them signing in
again.

## Remove a member

Choose **Remove** in their row and confirm. Within five minutes:

- their dashboard session stops reaching your organization
- the sign-in of their command line (`stephook login`) stops working

Site tokens they created keep working, because a site token belongs to the site and not to the
person. Revoke those in the site's settings if they should stop too.

## Leave an organization

Open **Account** at the top right, choose **Your account**, then **Leave**. You lose access to the
organization's sites, and your command-line sign-ins for it end. Only an admin can invite you back.
The only admin can't leave until someone else is an admin.

## The member limit

Your plan sets how many members an organization can have, counting invitations that are still
open. The free plan allows one. When the organization is full, the page shows the limit in place of
the invite form. To raise it, write to `hello@stephook.com` with your organization ID. An admin finds
the ID, with a button to copy it, further down the **Members** page.

## The organization's name

A new organization is called "My organization". An admin can rename it on the
**Members** page. The name appears in the invitation email, so set it before you invite anyone.

## Delete the organization

An admin can delete the whole organization with **Delete this organization**, at the end of the
**Members** page. Type its name to confirm.

Every site in it goes offline within a minute, and every token stops working. Every admin gets an email
that says who did it. For seven days an admin can choose **Undo** in the notice at the top of any page.
Each site that was live stays off until you switch it back on under **Releases**.

After seven days StepHook erases the organization: its sites, their results and events, and the list
of members. Each person keeps their own StepHook account.

To delete one site and keep the rest, see [Delete the site](/product-teams/site-settings/#delete-the-site).
