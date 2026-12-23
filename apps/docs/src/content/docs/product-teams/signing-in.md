---
title: Signing in
description: How to sign in to the StepHook dashboard, what each role can do, and how to move between organizations and sites.
sidebar:
  order: 1
---

The dashboard is at `app.stephook.com`. It is where your team builds journeys, publishes them and
learns from the feedback.

## Sign in or sign up

1. Open `app.stephook.com`. You are sent to the sign-in page at `login.stephook.com`.
2. Sign in with your email address and password, or with a passkey if you have added one.
3. New here? Choose **Sign up** on the same page. We email you a code to confirm the address.

The first time you sign in, StepHook makes an organization for you and you are its admin.

You can add a passkey or an authenticator app from the sign-in page once you have an account. A
passkey belongs to `login.stephook.com`, so it works for StepHook and nowhere else.

## Staying signed in

You stay signed in on a browser for 30 days. If your session ends while you are working, StepHook
sends you to sign in and then brings you back to the page you were on.

To sign out, open **Account** at the top right and choose **Sign out**. That ends the session in
this browser.

## Light or dark

Open **Account** and choose **Light**, **Dark** or **Same as the system** under **Appearance**.
StepHook remembers the choice in this browser only, so each of your computers can have its own.

## Sign out a command line

Each time you run `stephook login`, your organization gets a sign-in for that machine. It lasts 30
days. It can read, register elements and save drafts, and it can never publish or change members
or settings, whatever your role. Open **Account** and find **Command-line sign-ins** to see yours: the machine's name, when
you signed in and when it was last used. Choose **Sign out** and confirm to end one, for example
if you lost the machine. It stops working within a minute.

You see only your own. `stephook logout` ends the sign-in on the machine you run it on, the same
way. Nobody else, not even an admin, can see or end your sign-ins. An admin who removes you from
the organization ends them all.

## What each role can do

Everyone in an organization has one role. The dashboard shows only what your role can use. Where
something is missing, it says who can do it.

| Role   | Can                                                                                                               |
| ------ | ----------------------------------------------------------------------------------------------------------------- |
| Viewer | See sites, journeys, releases and results.                                                                        |
| Editor | Everything a viewer can, and build journeys, catalogs and briefs, and publish, roll back or switch a journey off. |
| Admin  | Everything an editor can, and add sites, change site settings, make tokens and manage members.                    |

## Organizations and sites

The top bar shows your organization and the site you are working on.

- **Organization.** If you are in more than one, choose the name to switch. The page reloads in
  the organization you picked.
- **Site.** Choose **Switch site** to move between your organization's sites, or **Sites** in the
  menu to see them all and add one.

Before you add your first site, an admin accepts StepHook's [terms](https://stephook.com/terms/) and
[privacy policy](https://stephook.com/privacy/) for the organization. StepHook keeps the version, the
time and who accepted.

For now, StepHook is for organizations in the United States, and in Canada outside Quebec. By
accepting, the admin confirms that yours is one.

A new organization starts with no site. Name your first site and StepHook opens its
[page](/product-teams/your-site/), with the steps to a first journey and the site key filled in.

## Signing in from the command line

The StepHook CLI signs in through the same account. It shows a short code and opens a page in
your browser; check that the code matches, then approve. The CLI never sees your password.

## If something goes wrong

- **"You are not signed in" after the sign-in page.** The sign-in took longer than ten minutes or
  was cancelled. Choose **Sign in** to start again.
- **"You don't have access to this".** Your role does not allow it. Ask an admin of your
  organization.
