/**
 * Removes the password hash from a user object before sending it to the client.
 */
export function sanitizeUser(user) {
  if (!user) return null;
  const { password, ...rest } = user;
  return rest;
}
