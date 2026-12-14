/** Search params the sign-in pages share. */
export type AuthSearch = {
  redirect?: string;
  email?: string;
};

export function authSearch(search: { redirect?: unknown; email?: unknown }): AuthSearch {
  return {
    redirect: typeof search.redirect === "string" ? search.redirect : undefined,
    email: typeof search.email === "string" ? search.email : undefined,
  };
}
