/** A site on Vue Router's hash mode. */
import { startSdk } from './sdk';
import { createApp, h } from 'vue';
import { createRouter, createWebHashHistory, RouterView } from 'vue-router';

startSdk();

const Book = {
  render: () =>
    h('form', { 'data-stephook': 'form' }, [
      h('h1', 'Book a table'),
      h('input', { 'data-stephook': 'date', 'aria-label': 'Date' }),
      h('div', { 'data-stephook': 'book' }, [
        h('button', { type: 'button', 'data-stephook': 'book-approve' }, 'Book it'),
      ]),
    ]),
};
const Home = { render: () => h('h1', 'Home') };

const router = createRouter({
  history: createWebHashHistory(),
  routes: [
    { path: '/', component: Home },
    { path: '/book', component: Book },
  ],
});
createApp({ render: () => h(RouterView) })
  .use(router)
  .mount('#app');
