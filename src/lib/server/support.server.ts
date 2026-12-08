// Callers must authenticate the admin before sending a support answer.
import { sql } from './db.server';
import { escapeHtml, tg } from './telegram.server';

export async function replyToSupport(userId: number, text: string) {
  const users = await sql<{lang: string}[]>`select lang from public.tg_users where id = ${userId}`;
  const user = users[0];
  if (!user) throw new Error('Foydalanuvchi topilmadi');
  const ru = user.lang === 'ru';
  await tg('sendMessage', { chat_id: userId,
    text: `${ru ? '💬 <b>Ответ поддержки:</b>' : "💬 <b>Qo'llab-quvvatlash javobi:</b>"}\n\n${escapeHtml(text)}`,
    parse_mode: 'HTML', reply_markup: { inline_keyboard: [[{
      text: ru ? '✍️ Написать ещё' : '✍️ Yana yozish', callback_data: 'sup:write', style: 'primary',
    }]] },
  });
  await sql`insert into public.support_messages (user_id, from_admin, text) values (${userId}, true, ${text})`;
}
