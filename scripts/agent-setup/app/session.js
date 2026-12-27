// Stands in for the garage's server, which knows who is signed in.
const customers = {
  sam: { name: 'Sam Rivera', phone: '604 555 0142' },
  alex: { name: 'Alex Chen', phone: '604 555 0177' },
};

let signedIn = 'sam';

/** The customer who is signed in now, or null. */
export async function getCustomer() {
  await new Promise((resolve) => setTimeout(resolve, 50));
  return customers[signedIn] ?? null;
}

export async function signIn(id) {
  signedIn = id;
}

export async function signOut() {
  signedIn = null;
}
