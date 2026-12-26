/** A site on Angular's hash location. The compiler comes first: this fixture has no build step of Angular's. */
import '@angular/compiler';
import { startSdk } from './sdk';
import { Component, provideZonelessChangeDetection } from '@angular/core';
import { bootstrapApplication } from '@angular/platform-browser';
import { provideRouter, RouterOutlet, withHashLocation } from '@angular/router';

startSdk();

const Book = Component({
  template: `<form data-stephook="form">
    <h1>Book a table</h1>
    <input data-stephook="date" aria-label="Date" />
    <div data-stephook="book">
      <button type="button" data-stephook="book-approve">Book it</button>
    </div>
  </form>`,
})(class {});
const Home = Component({ template: '<h1>Home</h1>' })(class {});
const App = Component({
  selector: 'app-root',
  imports: [RouterOutlet],
  template: '<router-outlet />',
})(class {});

void bootstrapApplication(App, {
  providers: [
    provideZonelessChangeDetection(),
    provideRouter(
      [
        { path: '', component: Home },
        { path: 'book', component: Book },
      ],
      withHashLocation(),
    ),
  ],
});
