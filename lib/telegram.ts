import 'server-only';

// Gửi thông báo Telegram (best-effort). Token ở TELEGRAM_BOT_TOKEN (server env, KHÔNG ra client).
// Telegram lỗi KHÔNG được chặn luồng chấm công/duyệt -> mọi hàm nuốt lỗi, trả boolean.

/** Escape ký tự đặc biệt cho Telegram parse_mode='HTML' (tránh lỗi 400 khi nội dung có <, >, &). */
export function escTelegramHtml(s: string | null | undefined): string {
  return String(s ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}

export async function sendTelegram(chatId: number | string | null | undefined, message: string): Promise<boolean> {
  const token = process.env.TELEGRAM_BOT_TOKEN;
  if (!token || !chatId) return false;
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), 4000);
  try {
    const res = await fetch(`https://api.telegram.org/bot${token}/sendMessage`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        chat_id: chatId,
        text: message,
        parse_mode: 'HTML',
        disable_web_page_preview: true,
      }),
      signal: ctrl.signal,
    });
    return res.ok;
  } catch {
    return false;
  } finally {
    clearTimeout(timer);
  }
}

export async function sendTelegramMany(
  chatIds: (number | string | null | undefined)[],
  message: string,
): Promise<void> {
  await Promise.all(chatIds.filter(Boolean).map((id) => sendTelegram(id, message)));
}
