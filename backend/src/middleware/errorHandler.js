/**
 * Global error handler — catches anything thrown by controllers
 * that isn't handled by their own try/catch.
 */
export function errorHandler(err, req, res, next) {
  if (res.headersSent) return next(err);

  console.error("[ERROR]", err.message);

  return res.status(500).json({
    success: false,
    message: "Something went wrong on the server.",
  });
}
