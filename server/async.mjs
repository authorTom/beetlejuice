// Express 4 only catches errors thrown synchronously. A rejected promise from an
// async handler is never passed to the error handler: it becomes an unhandled
// rejection, and from Node 15 onwards that stops the whole process. Every async
// route goes through this so a fault answers one request with a 500 instead of
// taking the server down for everyone.

export function asyncRoute(handler) {
  return (req, res, next) => Promise.resolve(handler(req, res, next)).catch(next)
}
