/** A site on React Router's `HashRouter`. */
import { startSdk } from './sdk';
import { createElement as h } from 'react';
import { createRoot } from 'react-dom/client';
import { HashRouter, Route, Routes } from 'react-router';

startSdk();

const Book = () =>
  h(
    'form',
    { 'data-stephook': 'form' },
    h('h1', null, 'Book a table'),
    h('input', { 'data-stephook': 'date', 'aria-label': 'Date' }),
    h(
      'div',
      { 'data-stephook': 'book' },
      h('button', { type: 'button', 'data-stephook': 'book-approve' }, 'Book it'),
    ),
  );

createRoot(document.getElementById('app')!).render(
  h(
    HashRouter,
    null,
    h(
      Routes,
      null,
      h(Route, { path: '/', element: h('h1', null, 'Home') }),
      h(Route, { path: '/book', element: h(Book) }),
    ),
  ),
);
