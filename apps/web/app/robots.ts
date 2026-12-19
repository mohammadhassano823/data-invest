import type { MetadataRoute } from 'next';

// Search engines may read the public pages only. Account areas and the login are never listed.
export default function robots(): MetadataRoute.Robots {
  return { rules: [{ userAgent: '*', allow: '/', disallow: ['/admin', '/investor', '/agent', '/api', '/login', '/register', '/change-password'] }] };
}
