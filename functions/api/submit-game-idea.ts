import type { GameIdeaSummary } from './brainstorm-game';

interface ChatMessage {
  role: 'user' | 'assistant';
  content: string;
}

function safeStr(val: unknown, maxLen: number): string {
  return typeof val === 'string' ? val.trim().slice(0, maxLen) : '';
}

function escapeHtml(str: string): string {
  return str
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export async function onRequestPost(context: {
  request: Request;
  env: Record<string, string | undefined>;
}) {
  try {
    const body = (await context.request.json().catch(() => null)) as {
      senderName?: unknown;
      senderUid?: unknown;
      roomCode?: unknown;
      summary?: Partial<GameIdeaSummary> | null;
      transcript?: unknown;
    } | null;

    const rawSummary = body?.summary;
    const title = safeStr(rawSummary?.title, 100);
    const concept = safeStr(rawSummary?.concept, 1500);
    if (!title || !concept) {
      return new Response(JSON.stringify({ error: 'Eksik fikir özeti.' }), {
        status: 400,
        headers: { 'Content-Type': 'application/json' },
      });
    }

    const tagline = safeStr(rawSummary?.tagline, 240);
    const playersAndDuration = safeStr(rawSummary?.playersAndDuration, 80) || 'Belirtilmedi';
    const aiFeasibility = safeStr(rawSummary?.aiFeasibility, 260) || 'Belirtilmedi';
    const howToPlay = (Array.isArray(rawSummary?.howToPlay) ? rawSummary.howToPlay : [])
      .map((s) => safeStr(s, 300))
      .filter(Boolean)
      .slice(0, 8);

    const senderName = safeStr(body?.senderName, 40) || 'Anonim Oyuncu';
    const senderUid = safeStr(body?.senderUid, 64) || 'unknown';
    const roomCode = safeStr(body?.roomCode, 12);
    const transcript = (Array.isArray(body?.transcript) ? body.transcript : [])
      .filter(
        (m): m is ChatMessage =>
          Boolean(m) &&
          typeof m === 'object' &&
          ((m as ChatMessage).role === 'user' || (m as ChatMessage).role === 'assistant') &&
          typeof (m as ChatMessage).content === 'string'
      )
      .slice(-10)
      .map((m) => ({
        role: m.role,
        content: m.content.trim().slice(0, 1200),
      }));

    const resendKey = context.env.RESEND_API_KEY;
    const toEmail = context.env.FEEDBACK_TO_EMAIL;
    const fromEmail =
      context.env.FEEDBACK_FROM_EMAIL || 'Game Hub Atolye <onboarding@resend.dev>';

    if (!resendKey || !toEmail) {
      return new Response(
        JSON.stringify({
          ok: false,
          emailSent: false,
          reason: 'E-posta servisi yapılandırılmamış.',
        }),
        {
          status: 503,
          headers: { 'Content-Type': 'application/json' },
        }
      );
    }

    const dateStr = new Date().toLocaleString('tr-TR', {
      timeZone: 'Europe/Istanbul',
    });

    const cleanSubjectTitle = title.replace(/[\r\n]+/g, ' ');
    const cleanSubjectSender = senderName.replace(/[\r\n]+/g, ' ');
    const subject = `[Game Hub Fikir] ${cleanSubjectTitle} — ${cleanSubjectSender}`.slice(0, 160);

    const howToPlayHtml = howToPlay
      .map((step) => `<li style="margin-bottom:6px;">${escapeHtml(step)}</li>`)
      .join('');

    const transcriptHtml = transcript
      .map(
        (m) => `
        <div style="margin-bottom:8px;padding:8px 12px;border-radius:8px;background:${
          m.role === 'user' ? '#eef2ff' : '#f4f4f5'
        };">
          <strong>${m.role === 'user' ? escapeHtml(senderName) : '🤖 AI Tasarımcı'}:</strong>
          <span>${escapeHtml(m.content)}</span>
        </div>`
      )
      .join('');

    const html = `
      <div style="font-family:system-ui,-apple-system,sans-serif;max-width:640px;margin:0 auto;color:#18181b;line-height:1.5;">
        <div style="background:#312e81;color:#fff;padding:20px 24px;border-radius:14px 14px 0 0;">
          <div style="font-size:12px;text-transform:uppercase;letter-spacing:1px;opacity:0.85;">Game Hub • Yeni Oyun Önerisi</div>
          <h1 style="margin:6px 0 0;font-size:22px;">${escapeHtml(title)}</h1>
          <p style="margin:4px 0 0;font-size:14px;opacity:0.9;">${escapeHtml(tagline)}</p>
        </div>

        <div style="border:1px solid #e4e4e7;border-top:none;padding:20px 24px;border-radius:0 0 14px 14px;background:#ffffff;">
          <table style="width:100%;font-size:13px;margin-bottom:16px;border-collapse:collapse;">
            <tr>
              <td style="padding:4px 0;color:#71717a;"><strong>Gönderen:</strong></td>
              <td style="padding:4px 0;">${escapeHtml(senderName)} (<code>${escapeHtml(senderUid)}</code>)${roomCode ? ` • Oda #${escapeHtml(roomCode)}` : ''}</td>
            </tr>
            <tr>
              <td style="padding:4px 0;color:#71717a;"><strong>Tarih:</strong></td>
              <td style="padding:4px 0;">${escapeHtml(dateStr)}</td>
            </tr>
            <tr>
              <td style="padding:4px 0;color:#71717a;"><strong>Kişi & Süre:</strong></td>
              <td style="padding:4px 0;">${escapeHtml(playersAndDuration)}</td>
            </tr>
            <tr>
              <td style="padding:4px 0;color:#71717a;"><strong>AI Uygunluk:</strong></td>
              <td style="padding:4px 0;color:#059669;font-weight:600;">${escapeHtml(aiFeasibility)}</td>
            </tr>
          </table>

          <h3 style="margin:16px 0 6px;font-size:15px;">🎯 Konsept & Amaç</h3>
          <p style="margin:0 0 14px;font-size:14px;color:#3f3f46;">${escapeHtml(concept)}</p>

          <h3 style="margin:16px 0 6px;font-size:15px;">🕹️ Nasıl Oynanır?</h3>
          <ol style="margin:0 0 18px;padding-left:20px;font-size:14px;color:#3f3f46;">
            ${howToPlayHtml}
          </ol>

          <hr style="border:none;border-top:1px solid #e4e4e7;margin:18px 0;" />

          <h4 style="margin:0 0 10px;font-size:13px;color:#71717a;text-transform:uppercase;">💬 AI Beyin Fırtınası Dökümü</h4>
          ${transcriptHtml}
        </div>
      </div>
    `;

    const resendRes = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${resendKey}`,
      },
      body: JSON.stringify({
        from: fromEmail,
        to: [toEmail],
        subject,
        html,
      }),
      signal: AbortSignal.timeout(10000),
    });

    if (!resendRes.ok) {
      return new Response(
        JSON.stringify({ ok: false, emailSent: false }),
        {
          status: 502,
          headers: { 'Content-Type': 'application/json' },
        }
      );
    }

    return new Response(JSON.stringify({ ok: true, emailSent: true }), {
      status: 200,
      headers: { 'Content-Type': 'application/json' },
    });
  } catch {
    return new Response(
      JSON.stringify({ error: 'Submit idea failed' }),
      {
        status: 500,
        headers: { 'Content-Type': 'application/json' },
      }
    );
  }
}