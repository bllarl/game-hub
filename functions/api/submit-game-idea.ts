import type { GameIdeaSummary } from './brainstorm-game';

interface ChatMessage {
  role: 'user' | 'assistant';
  content: string;
}

function escapeHtml(str: string): string {
  return str
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

export async function onRequestPost(context: {
  request: Request;
  env: Record<string, string | undefined>;
}) {
  try {
    const body = (await context.request.json()) as {
      senderName?: string;
      senderUid?: string;
      summary?: GameIdeaSummary;
      transcript?: ChatMessage[];
    };

    const summary = body.summary;
    if (!summary || !summary.title || !summary.concept) {
      return new Response(JSON.stringify({ error: 'Eksik fikir özeti.' }), {
        status: 400,
        headers: { 'Content-Type': 'application/json' },
      });
    }

    const senderName = (body.senderName || 'Anonim Oyuncu').trim().slice(0, 40);
    const senderUid = (body.senderUid || 'unknown').trim().slice(0, 64);
    const transcript = Array.isArray(body.transcript) ? body.transcript.slice(-10) : [];

    const resendKey = context.env.RESEND_API_KEY;
    const toEmail = context.env.FEEDBACK_TO_EMAIL;
    const fromEmail =
      context.env.FEEDBACK_FROM_EMAIL || 'Game Hub Atolye <onboarding@resend.dev>';

    if (!resendKey || !toEmail) {
      return new Response(
        JSON.stringify({
          ok: true,
          emailSent: false,
          reason: 'RESEND_API_KEY veya FEEDBACK_TO_EMAIL tanımlı değil',
        }),
        {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        }
      );
    }

    const dateStr = new Date().toLocaleString('tr-TR', {
      timeZone: 'Europe/Istanbul',
    });

    const subject = `[Game Hub Fikir] ${summary.title} — ${senderName}`;

    const howToPlayHtml = (summary.howToPlay || [])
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
          <h1 style="margin:6px 0 0;font-size:22px;">${escapeHtml(summary.title)}</h1>
          <p style="margin:4px 0 0;font-size:14px;opacity:0.9;">${escapeHtml(summary.tagline)}</p>
        </div>

        <div style="border:1px solid #e4e4e7;border-top:none;padding:20px 24px;border-radius:0 0 14px 14px;background:#ffffff;">
          <table style="width:100%;font-size:13px;margin-bottom:16px;border-collapse:collapse;">
            <tr>
              <td style="padding:4px 0;color:#71717a;"><strong>Gönderen:</strong></td>
              <td style="padding:4px 0;">${escapeHtml(senderName)} (<code>${escapeHtml(senderUid)}</code>)</td>
            </tr>
            <tr>
              <td style="padding:4px 0;color:#71717a;"><strong>Tarih:</strong></td>
              <td style="padding:4px 0;">${escapeHtml(dateStr)}</td>
            </tr>
            <tr>
              <td style="padding:4px 0;color:#71717a;"><strong>Kişi & Süre:</strong></td>
              <td style="padding:4px 0;">${escapeHtml(summary.playersAndDuration)}</td>
            </tr>
            <tr>
              <td style="padding:4px 0;color:#71717a;"><strong>AI Uygunluk:</strong></td>
              <td style="padding:4px 0;color:#059669;font-weight:600;">${escapeHtml(summary.aiFeasibility)}</td>
            </tr>
          </table>

          <h3 style="margin:16px 0 6px;font-size:15px;">🎯 Konsept & Amaç</h3>
          <p style="margin:0 0 14px;font-size:14px;color:#3f3f46;">${escapeHtml(summary.concept)}</p>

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
    });

    if (!resendRes.ok) {
      const errDetail = await resendRes.text();
      return new Response(
        JSON.stringify({ ok: false, emailSent: false, detail: errDetail }),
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
  } catch (err) {
    return new Response(
      JSON.stringify({ error: 'Submit idea failed', detail: String(err) }),
      {
        status: 500,
        headers: { 'Content-Type': 'application/json' },
      }
    );
  }
}