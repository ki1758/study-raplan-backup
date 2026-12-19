// 아침 '오늘 할 일' 알림 보내기. GitHub Actions가 매시 정각에 실행한다(한국 시간 기준).
// backup.json의 push 설정(hour, subs)을 읽고, 정한 시각이 지났고 오늘 아직 안 보냈으면 보낸다.
const fs = require('fs');
const webpush = require('web-push');
const crypto = require('crypto');
const P = require('./plan.js');

// 알림 열쇠: 저장소 비밀값 VAPID_SEED(아무 긴 문장)에서 매번 같은 열쇠를 만든다. 공개 열쇠만 파일로 올려 앱이 읽는다.
const seed = process.env.VAPID_SEED || '';
if (seed.length < 16) { console.log('VAPID_SEED 비밀값(16자 이상)을 먼저 등록해 주세요.'); process.exit(1); }
const N = BigInt('0xffffffff00000000ffffffffffffffffbce6faada7179e84f3b9cac2fc632551');
const d = (BigInt('0x' + crypto.createHash('sha256').update('study-replan:' + seed).digest('hex')) % (N - 1n)) + 1n;
const ecdh = crypto.createECDH('prime256v1'); ecdh.setPrivateKey(Buffer.from(d.toString(16).padStart(64, '0'), 'hex'));
const b64u = b => b.toString('base64').replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const VPUB = b64u(ecdh.getPublicKey()), VPRIV = b64u(ecdh.getPrivateKey());
if (!fs.existsSync('vapid-public.txt') || fs.readFileSync('vapid-public.txt', 'utf8').trim() !== VPUB) fs.writeFileSync('vapid-public.txt', VPUB + '\n');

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

webpush.setVapidDetails('https://ki1758.github.io/study-raplan/', VPUB, VPRIV);
(async () => {
  let ok = 0;
  for (const s of subs) {
    try { await webpush.sendNotification({ endpoint: s.endpoint, keys: s.keys }, payload, { TTL: 6 * 3600 }); ok++; }
    catch (e) { console.log('보내기 실패', e.statusCode || e.message); }
  }
  console.log(`${ok}/${subs.length}개 기기에 보냄: ${body}`);
  if (!force) fs.writeFileSync(sentFile, JSON.stringify({ date: today, ok }));
})();
