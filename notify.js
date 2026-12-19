// 아침 '오늘 할 일' 알림 보내기. GitHub Actions가 매시 정각에 실행한다(한국 시간 기준).
// backup.json의 push 설정(hour, subs)을 읽고, 정한 시각이 지났고 오늘 아직 안 보냈으면 보낸다.
const fs = require('fs');
const webpush = require('web-push');
const P = require('./plan.js');

const S = JSON.parse(fs.readFileSync('backup.json', 'utf8'));
const push = S.push || {};
const subs = push.subs || [];
const today = P.today(), hour = new Date().getHours(), want = push.hour ?? 8;
const sentFile = 'sent.json';
const sent = fs.existsSync(sentFile) ? JSON.parse(fs.readFileSync(sentFile, 'utf8')) : {};
const force = process.env.FORCE === '1';

if (!subs.length) { console.log('알림 받을 기기 없음'); process.exit(0); }
if (!force && (sent.date === today || hour < want || hour > want + 3)) { console.log(`보낼 때 아님 (지금 ${hour}시, 설정 ${want}시, 마지막 ${sent.date})`); process.exit(0); }

const list = (S.books || []).filter(b => { P.sync(b, today); const c = P.curChunk(b, today); return c && !b.cur.zero && !c.done; });
if (!list.length && !force) { console.log('오늘은 쉬는 날'); fs.writeFileSync(sentFile, JSON.stringify({ date: today, note: 'rest' })); process.exit(0); }
const body = list.length ? list.map(b => `${b.name} ${P.labelR(b, P.curChunk(b, today).r)}`).join(', ') : '오늘은 쉬는 날이에요.';
const payload = JSON.stringify({ title: '오늘의 학습지가 준비됐어요', body });

webpush.setVapidDetails('https://ki1758.github.io/study-raplan/', process.env.VAPID_PUBLIC, process.env.VAPID_PRIVATE);
(async () => {
  let ok = 0;
  for (const s of subs) {
    try { await webpush.sendNotification({ endpoint: s.endpoint, keys: s.keys }, payload, { TTL: 6 * 3600 }); ok++; }
    catch (e) { console.log('보내기 실패', e.statusCode || e.message); }
  }
  console.log(`${ok}/${subs.length}개 기기에 보냄: ${body}`);
  if (!force) fs.writeFileSync(sentFile, JSON.stringify({ date: today, ok }));
})();
