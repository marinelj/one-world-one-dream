// A pretend sign-in provider, for local tests only. Supabase Auth treats it as "keycloak", which lets a test
// walk the same path as "Continue with Google / Apple": provider -> Supabase -> /auth/callback -> signed in.
import http from 'node:http';
const EMAIL = process.env.FAKE_IDP_EMAIL || 'oauth-dreamer@example.com';
http.createServer((req, res) => {
  const url = new URL(req.url, 'http://x');
  const p = url.pathname.replace(/^\/realms\/test\/protocol\/openid-connect/, '');
  if (p === '/auth') {
    const back = new URL(url.searchParams.get('redirect_uri'));
    back.searchParams.set('code', 'fake-code');
    back.searchParams.set('state', url.searchParams.get('state') || '');
    res.writeHead(302, { location: back.toString() });
    return res.end();
  }
  if (p === '/token') {
    res.writeHead(200, { 'content-type': 'application/json' });
    return res.end(JSON.stringify({ access_token: 'fake-access', token_type: 'Bearer', expires_in: 3600 }));
  }
  if (p === '/userinfo') {
    res.writeHead(200, { 'content-type': 'application/json' });
    return res.end(JSON.stringify({ sub: 'fake-user-1', email: EMAIL, email_verified: true, name: 'OAuth Dreamer' }));
  }
  res.writeHead(404);
  res.end('no route');
}).listen(54400, '0.0.0.0', () => console.log('fake sign-in provider on 54400'));
