// OllieWise.com worker: serves the static site and handles the email list.
// POST /api/waitlist  { email, phone? }  ->  stored in D1 (binding: DB), welcome
// email sent via Resend (secret: RESEND_API_KEY).
// POST /api/news      { email }          ->  same table, marked news = 1: a few
// emails a year for big moments, never a newsletter (founder, 2026-12-07).
// GET/POST /unsubscribe?id=&t=           ->  removes the address from the list.
// The link carries the row id and a signature (secret: UNSUBSCRIBE_SECRET),
// never the email itself. Without the secret, emails fall back to "reply".

const WELCOME_FROM = 'Ollie at OllieWise <hello@olliewise.com>';
// ⭐ Public launch (January 2027): the apps are in the stores, so every
// email points to the store listings. The site no longer shows the signup
// form; this endpoint stays so an old link or a cached page still gets an
// answer. (Beta, 2026-11-06 to launch: TestFlight and Play open testing.)
const APP_STORE_LINK = 'https://apps.apple.com/app/id6812908977';
const PLAY_STORE_LINK = 'https://play.google.com/store/apps/details?id=com.olliewise.app';

const SITE = 'https://olliewise.com';

async function signature(env, email) {
  const enc = new TextEncoder();
  const key = await crypto.subtle.importKey(
    'raw', enc.encode(env.UNSUBSCRIBE_SECRET),
    { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  const mac = await crypto.subtle.sign('HMAC', key, enc.encode(email));
  return [...new Uint8Array(mac)].slice(0, 16)
    .map((b) => b.toString(16).padStart(2, '0')).join('');
}

// The address's own unsubscribe link, or '' when it cannot be made.
async function unsubscribeLink(env, email) {
  if (!env.UNSUBSCRIBE_SECRET) return '';
  try {
    const row = await env.DB.prepare(
      'SELECT rowid AS id FROM waitlist WHERE email = ?'
    ).bind(email).first();
    if (!row) return '';
    return `${SITE}/unsubscribe?id=${row.id}&t=${await signature(env, email)}`;
  } catch (e) {
    return '';
  }
}

function wrap(inner, unsub) {
  return `<div style="background:#FAF6EF; padding:32px 16px; font-family:-apple-system,'Segoe UI',sans-serif; color:#3A2E28;">
  <div style="max-width:520px; margin:0 auto; background:#ffffff; border-radius:20px; padding:32px;">${inner}
    <p style="line-height:1.6; margin:0 0 20px;">Talk soon,<br>Ollie</p>
    <p style="font-size:12px; color:#7A6E68; margin:0;">You asked for OllieWise at olliewise.com. ${unsub
      ? `To leave the list, <a href="${unsub}" style="color:#7A6E68;">unsubscribe here</a>.`
      : 'To leave the list, reply and say so.'}</p>
  </div>
</div>`;
}
const P = (t) => `<p style="line-height:1.6; margin:0 0 14px;">${t}</p>`;

const IPHONE_SUBJECT = 'Your OllieWise link';
const IPHONE_HTML = (unsub) => wrap(`
    <h1 style="font-size:22px; margin:0 0 16px;">Welcome to the nest</h1>
    ${P('Thank you for trying OllieWise. Open this email on your iPhone, then:')}
    ${P(`<strong>1.</strong> Tap here: <a href="${APP_STORE_LINK}" style="color:#3A2E28;">OllieWise on the App Store</a>`)}
    ${P('<strong>2.</strong> Install OllieWise and say hello to Ollie.')}
    ${P('Your honest feedback shapes OllieWise. Reply to this email any time.')}`, unsub);

const ANDROID_SUBJECT = 'Your OllieWise link';
const ANDROID_HTML = (unsub) => wrap(`
    <h1 style="font-size:22px; margin:0 0 16px;">Welcome to the nest</h1>
    ${P('Thank you for trying OllieWise. Open this email on your Android phone, then:')}
    ${P(`<strong>1.</strong> Tap here: <a href="${PLAY_STORE_LINK}" style="color:#3A2E28;">OllieWise on Google Play</a>`)}
    ${P('<strong>2.</strong> Install OllieWise and say hello to Ollie.')}
    ${P('Your honest feedback shapes OllieWise. Reply to this email any time.')}`, unsub);

const WELCOME_SUBJECT = 'Your OllieWise link';
const WELCOME_HTML = (unsub) => wrap(`
    <h1 style="font-size:22px; margin:0 0 16px;">Welcome to the nest</h1>
    ${P('Thank you for trying OllieWise. Open this email on your phone, then tap the one that matches it:')}
    ${P(`<a href="${APP_STORE_LINK}" style="color:#3A2E28;">OllieWise on the App Store</a> (iPhone)`)}
    ${P(`<a href="${PLAY_STORE_LINK}" style="color:#3A2E28;">OllieWise on Google Play</a> (Android)`)}
    ${P('Your honest feedback shapes OllieWise. Reply to this email any time.')}`, unsub);

const NEWS_SUBJECT = "You're on Ollie's news list";
const NEWS_HTML = (unsub) => wrap(`
    <h1 style="font-size:22px; margin:0 0 16px;">Thank you</h1>
    ${P('Ollie will write only when there is big news, a few times a year.')}
    ${P('If you have not tried OllieWise yet, it is free to download:')}
    ${P(`<a href="${APP_STORE_LINK}" style="color:#3A2E28;">OllieWise on the App Store</a> (iPhone)`)}
    ${P(`<a href="${PLAY_STORE_LINK}" style="color:#3A2E28;">OllieWise on Google Play</a> (Android)`)}`, unsub);

async function resendEmail(env, to, subject, html, unsub) {
  const message = { from: WELCOME_FROM, to, subject, html };
  // One click unsubscribe from the mail app itself (RFC 8058).
  if (unsub) {
    message.headers = {
      'List-Unsubscribe': `<${unsub}>`,
      'List-Unsubscribe-Post': 'List-Unsubscribe=One-Click',
    };
  }
  await fetch('https://api.resend.com/emails', {
    method: 'POST',
    headers: {
      'Authorization': `Bearer ${env.RESEND_API_KEY}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify(message),
  });
}

async function sendWelcome(env, email, phone) {
  try {
    const unsub = await unsubscribeLink(env, email);
    if (phone === 'iphone') {
      await resendEmail(env, email, IPHONE_SUBJECT, IPHONE_HTML(unsub), unsub);
    } else if (phone === 'android') {
      await resendEmail(env, email, ANDROID_SUBJECT, ANDROID_HTML(unsub), unsub);
    } else {
      await resendEmail(env, email, WELCOME_SUBJECT, WELCOME_HTML(unsub), unsub);
    }
  } catch (e) {
    // Never let a failed email break the signup itself.
  }
}

async function sendNews(env, email) {
  try {
    const unsub = await unsubscribeLink(env, email);
    await resendEmail(env, email, NEWS_SUBJECT, NEWS_HTML(unsub), unsub);
  } catch (e) {
    // Never let a failed email break the signup itself.
  }
}

function page(title, body) {
  return new Response(`<!DOCTYPE html>
<html lang="en"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="robots" content="noindex">
<title>${title} · OllieWise</title></head>
<body style="margin:0; background:#FAF6EF; font-family:-apple-system,'Segoe UI',sans-serif; color:#3A2E28;">
<div style="max-width:480px; margin:64px auto; background:#fff; border-radius:20px; padding:32px; text-align:center;">
<h1 style="font-size:24px; margin:0 0 14px;">${title}</h1>${body}
<p style="margin:24px 0 0;"><a href="/" style="color:#3A2E28; font-weight:600; text-decoration:none;">Back to OllieWise</a></p>
</div></body></html>`, { headers: { 'Content-Type': 'text/html; charset=utf-8' } });
}
const PP = (t) => `<p style="line-height:1.6; margin:0 0 14px;">${t}</p>`;

// GET shows a button, POST removes. Mail scanners open links on their own,
// so a plain visit never unsubscribes anyone. POST also serves the one
// click unsubscribe that mail apps send.
async function unsubscribe(request, env, url) {
  const id = Number(url.searchParams.get('id'));
  const t = String(url.searchParams.get('t') || '');
  const broken = page('That link did not work',
    PP('Reply to any email from Ollie and we will take you off the list.'));
  if (!env.UNSUBSCRIBE_SECRET || !Number.isInteger(id) || id <= 0 || !t) return broken;

  let row;
  try {
    row = await env.DB.prepare(
      'SELECT email FROM waitlist WHERE rowid = ?'
    ).bind(id).first();
  } catch (e) {
    return broken;
  }
  const done = page("You're off the list", PP('Ollie will not email you again.'));
  if (!row) return done;
  if (t !== await signature(env, row.email)) return broken;

  if (request.method === 'POST') {
    try {
      await env.DB.prepare('DELETE FROM waitlist WHERE rowid = ?').bind(id).run();
    } catch (e) {
      return broken;
    }
    return done;
  }
  return page('Leave the list?',
    PP('Ollie will stop emailing you, and your address is deleted.') +
    `<form method="post"><button type="submit" style="background:#3A2E28; color:#fff; border:none; border-radius:999px; padding:12px 26px; font-size:16px; font-weight:700; cursor:pointer;">Unsubscribe</button></form>`);
}

function json(status, body) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}

// The Shorts on Learn and Questions. Safari on iPhone plays a video only when
// the server can send it in pieces (status 206), and static assets are always
// sent whole, so /video/<name>.mp4 reads /shorts/<name>.mp4 and cuts the piece.
async function video(request, env, url, name) {
  const file = await env.ASSETS.fetch(new Request(`${url.origin}/shorts/${name}.mp4`));
  if (!file.ok) return new Response('Not found', { status: 404 });
  const bytes = await file.arrayBuffer();
  const size = bytes.byteLength;
  const headers = {
    'Content-Type': 'video/mp4',
    'Accept-Ranges': 'bytes',
    'Cache-Control': 'public, max-age=86400',
  };
  const head = request.method === 'HEAD';
  const range = /^bytes=(\d*)-(\d*)$/.exec(request.headers.get('Range') || '');
  if (!range || (!range[1] && !range[2])) {
    headers['Content-Length'] = String(size);
    return new Response(head ? null : bytes, { headers });
  }
  // "500-" is from 500 on, "-500" is the last 500 bytes.
  const start = range[1] ? Number(range[1]) : Math.max(0, size - Number(range[2]));
  const end = range[1] && range[2] ? Math.min(Number(range[2]), size - 1) : size - 1;
  if (start > end) {
    return new Response(null, { status: 416, headers: { 'Content-Range': `bytes */${size}` } });
  }
  headers['Content-Range'] = `bytes ${start}-${end}/${size}`;
  headers['Content-Length'] = String(end - start + 1);
  return new Response(head ? null : bytes.slice(start, end + 1), { status: 206, headers });
}

export default {
  async fetch(request, env, ctx) {
    const url = new URL(request.url);

    if (url.pathname === '/api/waitlist' && request.method === 'POST') {
      let email = '';
      let phone = '';
      let honeypot = '';
      try {
        const form = await request.formData();
        email = String(form.get('email') || '').trim().toLowerCase();
        phone = String(form.get('phone') || '').trim().toLowerCase();
        honeypot = String(form.get('nickname') || '');
      } catch {
        return json(400, { ok: false, error: 'bad request' });
      }

      // Bots love filling hidden fields; humans never see it.
      if (honeypot) return json(200, { ok: true });

      // Light validation — the real gate is the double-opt-in email later.
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email) || email.length > 254) {
        return json(400, { ok: false, error: 'invalid email' });
      }

      // Which phone they use is optional and only ever one of two values.
      if (phone !== 'iphone' && phone !== 'android') phone = '';

      let inserted = false;
      try {
        const res = await env.DB.prepare(
          'INSERT OR IGNORE INTO waitlist (email) VALUES (?)'
        ).bind(email).run();
        inserted = res.meta.changes > 0;
      } catch (e) {
        return json(500, { ok: false, error: 'storage error' });
      }
      // The phone is saved in a second step, so a problem here can never
      // lose a signup. The column is added the first time it is needed.
      if (phone) {
        const savePhone = () => env.DB.prepare(
          "UPDATE waitlist SET phone = ? WHERE email = ? AND (phone IS NULL OR phone = '')"
        ).bind(phone, email).run();
        try {
          await savePhone();
        } catch (e) {
          try {
            await env.DB.prepare('ALTER TABLE waitlist ADD COLUMN phone TEXT').run();
            await savePhone();
          } catch (e2) {
            // Leave the signup as it is: email saved, phone not recorded.
          }
        }
      }
      // The invite goes out on a first signup, and also to an earlier
      // waitlist signup who comes back and picks a phone (2026-11-06), sent
      // after the response so the visitor never waits on it.
      if ((inserted || phone) && env.RESEND_API_KEY) {
        ctx.waitUntil(sendWelcome(env, email, phone));
      }
      return json(200, { ok: true, already: !inserted });
    }

    if (url.pathname === '/api/news' && request.method === 'POST') {
      let email = '';
      let honeypot = '';
      try {
        const form = await request.formData();
        email = String(form.get('email') || '').trim().toLowerCase();
        honeypot = String(form.get('nickname') || '');
      } catch {
        return json(400, { ok: false, error: 'bad request' });
      }
      if (honeypot) return json(200, { ok: true });
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email) || email.length > 254) {
        return json(400, { ok: false, error: 'invalid email' });
      }

      // A news signup is a clear yes to news, so it is stored as news = 1.
      // Earlier signups asked for an app link only and keep news empty.
      // The column is added the first time it is needed.
      const markNews = () => env.DB.prepare(
        'UPDATE waitlist SET news = 1 WHERE email = ? AND (news IS NULL OR news = 0)'
      ).bind(email).run();
      let added = false;
      try {
        await env.DB.prepare(
          'INSERT OR IGNORE INTO waitlist (email) VALUES (?)'
        ).bind(email).run();
        let res;
        try {
          res = await markNews();
        } catch (e) {
          await env.DB.prepare('ALTER TABLE waitlist ADD COLUMN news INTEGER').run();
          res = await markNews();
        }
        added = res.meta.changes > 0;
      } catch (e) {
        return json(500, { ok: false, error: 'storage error' });
      }
      if (added && env.RESEND_API_KEY) ctx.waitUntil(sendNews(env, email));
      return json(200, { ok: true, already: !added });
    }

    if (url.pathname === '/unsubscribe' &&
        (request.method === 'GET' || request.method === 'POST')) {
      return unsubscribe(request, env, url);
    }

    const short = /^\/video\/([a-z-]+)\.mp4$/.exec(url.pathname);
    if (short && (request.method === 'GET' || request.method === 'HEAD')) {
      return video(request, env, url, short[1]);
    }

    // Everything else: the static site.
    return env.ASSETS.fetch(request);
  },
};
