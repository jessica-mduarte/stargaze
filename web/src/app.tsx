import { Route, Router, Switch } from 'wouter-preact';
import { useHashLocation } from 'wouter-preact/use-hash-location';

// Placeholder shell; the real app shell, pages and data hook come in task 4.1.
export function App() {
  return (
    <Router hook={useHashLocation}>
      <Switch>
        <Route path="/">
          <main class="p-6">
            <h1 class="text-2xl font-semibold">Stargaze</h1>
          </main>
        </Route>
      </Switch>
    </Router>
  );
}
