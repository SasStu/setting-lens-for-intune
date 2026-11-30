/** Reloads the options page; its own module so tests can replace it (jsdom does not let location.reload be stubbed). */
export const reloadPage = (): void => { location.reload(); };
