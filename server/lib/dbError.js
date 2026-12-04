/**
 * Maps raw Prisma / MongoDB connection exceptions to clean, actionable messages
 * while preserving full diagnostics in server logs.
 */
export function formatDbErrorMessage(err, fallback = 'Database request failed.') {
  const raw = String(err?.message || '');
  if (
    raw.includes('Server selection timeout') ||
    raw.includes('ReplicaSetNoPrimary') ||
    raw.includes('received fatal alert: InternalError') ||
    raw.includes('Error creating a database connection')
  ) {
    return 'Unable to connect to MongoDB Atlas (TLS/network rejected). Verify DATABASE_URL and ensure 0.0.0.0/0 is added in MongoDB Atlas Network Access.';
  }
  return raw || fallback;
}
