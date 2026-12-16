import { render } from '@testing-library/react';
import { createMemoryRouter, RouterProvider } from 'react-router-dom';
import { AppProviders } from '@/app/providers';
import { routerFuture, routes } from '@/app/routes';

export function renderRoute(path = '/') {
  const router = createMemoryRouter(routes, { initialEntries: [path], future: routerFuture });
  return {
    router,
    ...render(
      <AppProviders>
        <RouterProvider router={router} future={{ v7_startTransition: true }} />
      </AppProviders>,
    ),
  };
}
