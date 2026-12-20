export function isPlatformAdmin(email) {
  const allowedEmails = (process.env.PLATFORM_ADMIN_EMAILS ?? '')
    .split(',')
    .map((item) => item.trim().toLowerCase())
    .filter(Boolean);
  return allowedEmails.includes(String(email ?? '').trim().toLowerCase());
}

export function requirePlatformAdmin(req, res, next) {
  if (!isPlatformAdmin(req.account?.email)) {
    return res.status(403).json({ error: 'Platform administrator access required' });
  }
  next();
}
