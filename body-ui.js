// 「체내 영향」 탭 화면. 계산은 모두 body-model.js에서 해요.
import { ADDITIVES, DISCLAIMER, absorbedAmount, analyzeDay, mgFromFood, remainingAfter } from './body-model.js';

const $ = (s) => document.querySelector(s);
const esc = (s) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const fmt = (x) => (x == null || isNaN(x) ? '-' : x < 10 ? (Math.round(x * 10) / 10).toLocaleString('ko-KR') : Math.round(x).toLocaleString('ko-KR'));
const load = (k, d) => { try { const v = JSON.parse(localStorage.getItem(k)); return v ?? d; } catch { return d; } };
const save = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch {} };
const TONE = { ok: 'var(--g1)', warn: 'var(--g3)', over: 'var(--g4)', none: 'var(--muted)' };

let intakes = load('body:intakes', []);
let weight = load('body:weight', 60);
let later = load('body:later', 0);

const PRESETS = [
  { label: '비타500 1병', key: 'vitaminC', name: '비타500 1병', mg: 500, note: '제품 표시값 500mg' },
  { label: '비타500 2병', key: 'vitaminC', name: '비타500 2병', mg: 1000, note: '제품 표시값 500mg × 2' },
  { label: '에너지음료 1캔 (예시)', key: 'caffeine', name: '에너지음료 1캔', mg: 100, note: '예시값 100mg — 포장의 카페인 표시값으로 바꿔 주세요' },
  { label: '소시지 50g', key: 'nitrite', name: '소시지 50g', grams: 50, conc: 70, note: '사용기준 최대치(70mg/kg) 가정' },
];

/* ---------- 입력 폼 ---------- */
function formMode() {
  const key = $('#b-key').value;
  const food = key === 'nitrite';
  $('#b-mg-wrap').hidden = food;
  $('#b-food-wrap').hidden = !food;
  $('#b-hint').textContent = food
    ? '아질산은 포장에 양이 표시되지 않아요. 먹은 양(g)과 농도(mg/kg)로 계산해요. 기본 농도 70mg/kg은 법정 사용기준 최대치를 가정한 값이고, 실제 잔류량은 제품마다 달라요.'
    : key === 'unknown'
      ? '흡수 자료가 없는 첨가물은 모두 흡수된다고 가정해요(F = 1).'
      : '포장의 영양정보나 표시값에 적힌 양(mg)을 넣어 주세요.';
}

function addIntake(it) {
  intakes.push({ ...it, id: Date.now() + Math.random() });
  save('body:intakes', intakes);
  render();
}

function bindForm() {
  $('#b-weight').value = weight;
  $('#b-later').value = later;
  $('#b-conc').value = ADDITIVES.nitrite.defaultConcMgPerKg;
  formMode();
  $('#b-key').addEventListener('change', formMode);
  $('#b-weight').addEventListener('input', (e) => { const v = parseFloat(e.target.value); if (v > 0) { weight = v; save('body:weight', v); render(); } });
  $('#b-later').addEventListener('input', (e) => { const v = parseFloat(e.target.value); later = v >= 0 ? v : 0; save('body:later', later); render(); });
  $('#b-form').addEventListener('submit', (e) => {
    e.preventDefault();
    const key = $('#b-key').value;
    const name = $('#b-name').value.trim() || ADDITIVES[key].name;
    const hoursAgo = Math.max(0, parseFloat($('#b-ago').value) || 0);
    let mg, detail = '';
    if (key === 'nitrite') {
      const g = parseFloat($('#b-grams').value), c = parseFloat($('#b-conc').value);
      if (!(g > 0) || !(c >= 0)) { $('#b-grams').focus(); return; }
      mg = mgFromFood(g, c);
      detail = `${fmt(g)}g × ${fmt(c)}mg/kg`;
    } else {
      mg = parseFloat($('#b-mg').value);
      if (!(mg > 0)) { $('#b-mg').focus(); return; }
    }
    addIntake({ key, name, mg, hoursAgo, detail });
    $('#b-name').value = ''; $('#b-mg').value = ''; $('#b-grams').value = '';
  });
  $('#b-presets').innerHTML = PRESETS.map((p, i) => `<button type="button" class="btn ghost" data-preset="${i}" title="${esc(p.note)}">${esc(p.label)}</button>`).join(' ');
  $('#b-presets').addEventListener('click', (e) => {
    const b = e.target.closest('[data-preset]'); if (!b) return;
    const p = PRESETS[+b.dataset.preset];
    const mg = p.key === 'nitrite' ? mgFromFood(p.grams, p.conc) : p.mg;
    addIntake({ key: p.key, name: p.name, mg, hoursAgo: 0, detail: p.note });
  });
  $('#b-list').addEventListener('click', (e) => {
    const b = e.target.closest('[data-del]'); if (!b) return;
    intakes = intakes.filter((x) => String(x.id) !== b.dataset.del);
    save('body:intakes', intakes); render();
  });
  $('#b-clear').addEventListener('click', () => { intakes = []; save('body:intakes', intakes); render(); });
}

/* ---------- 그래프 ---------- */
const W = 320, H = 170, L = 44, R = 12, T = 14, B = 34;
const nice = (v) => { const e = 10 ** Math.floor(Math.log10(v)); const m = v / e; return (m <= 1 ? 1 : m <= 2 ? 2 : m <= 5 ? 5 : 10) * e; };
function axes(xMax, yMax, xLabel, yLabel) {
  const X = (x) => L + (x / xMax) * (W - L - R), Y = (y) => H - B - (y / yMax) * (H - T - B);
  const tick = (v) => (v >= 1000 ? `${v / 1000}k` : String(Math.round(v * 10) / 10));
  const xs = [0, xMax / 2, xMax], ys = [0, yMax / 2, yMax];
  const g = `<g font-size="10" fill="var(--muted)">
    <line x1="${L}" y1="${H - B}" x2="${W - R}" y2="${H - B}" stroke="var(--rule)"/><line x1="${L}" y1="${T}" x2="${L}" y2="${H - B}" stroke="var(--rule)"/>
    ${xs.map((v) => `<text x="${X(v)}" y="${H - B + 13}" text-anchor="middle">${tick(v)}</text>`).join('')}
    ${ys.map((v) => `<text x="${L - 5}" y="${Y(v) + 3}" text-anchor="end">${tick(v)}</text>`).join('')}
    <text x="${(L + W - R) / 2}" y="${H - 4}" text-anchor="middle">${esc(xLabel)}</text>
    <text x="10" y="${(T + H - B) / 2}" text-anchor="middle" transform="rotate(-90 10 ${(T + H - B) / 2})">${esc(yLabel)}</text></g>`;
  return { X, Y, g };
}

function saturationSVG(r) {
  const p = r.params, maxD = Math.max(...r.doses.map((d) => d.D)), xMax = Math.max(2000, nice(maxD * 1.2));
  const { X, Y, g } = axes(xMax, xMax, '한 번에 먹은 양 D (mg)', '흡수량 A (mg)');
  const pts = Array.from({ length: 61 }, (_, i) => { const d = (xMax * i) / 60; return `${X(d).toFixed(1)},${Y(absorbedAmount(d, p)).toFixed(1)}`; }).join(' ');
  const dots = r.doses.map((d) => `<circle cx="${X(d.D)}" cy="${Y(d.A)}" r="5" fill="var(--accent)"><title>${fmt(d.D)}mg → ${fmt(d.A)}mg</title></circle>
    <line x1="${X(d.D)}" y1="${Y(0)}" x2="${X(d.D)}" y2="${Y(d.A)}" stroke="var(--accent)" stroke-dasharray="2 3"/>`).join('');
  return `<svg viewBox="0 0 ${W} ${H}" role="img" aria-label="비타민C 먹은 양과 흡수량 곡선" style="width:100%;max-width:420px">${g}
    <line x1="${X(0)}" y1="${Y(0)}" x2="${X(xMax)}" y2="${Y(xMax)}" stroke="var(--muted)" stroke-dasharray="4 4"/>
    <text x="${L + 8}" y="${T + 10}" font-size="10" fill="var(--muted)">점선: 다 흡수된다면 (A = D)</text>
    <text x="${L + 8}" y="${T + 24}" font-size="10" fill="var(--accent)">곡선: 공통식 A = A_max·D ÷ (K + D)</text>
    <polyline points="${pts}" fill="none" stroke="var(--accent)" stroke-width="2"/>${dots}</svg>
    <p class="note" style="margin:0">점: 오늘 먹은 ${r.doses.map((d) => `${fmt(d.D)}mg → ${fmt(d.A)}mg`).join(', ')}. 한 번에 많이 먹을수록 곡선이 점선에서 멀어져요.</p>`;
}

function decaySVG(r) {
  const hl = r.params.halfLifeHours, span = Math.max(6, Math.ceil(hl * 5)), maxT = Math.max(span, Math.ceil(later + 1));
  const at = (t) => r.doses.reduce((s, d) => s + remainingAfter(d.A, d.hoursAgo + t, hl), 0);
  const y0 = Math.max(at(0), 1e-6), yMax = nice(y0 * 1.05);
  const { X, Y, g } = axes(maxT, yMax, '지금부터 지난 시간 (h)', '몸에 남은 양 (mg)');
  const pts = Array.from({ length: 61 }, (_, i) => { const t = (maxT * i) / 60; return `${X(t).toFixed(1)},${Y(at(t)).toFixed(1)}`; }).join(' ');
  const lt = Math.min(later, maxT), lv = at(lt);
  return `<svg viewBox="0 0 ${W} ${H}" role="img" aria-label="${esc(r.name)} 몸속 잔류량 그래프" style="width:100%;max-width:420px">${g}
    <polyline points="${pts}" fill="none" stroke="var(--accent)" stroke-width="2"/>
    <line x1="${X(lt)}" y1="${Y(0)}" x2="${X(lt)}" y2="${Y(lv)}" stroke="var(--g3)" stroke-dasharray="2 3"/>
    <circle cx="${X(lt)}" cy="${Y(lv)}" r="5" fill="var(--g3)"/>
    <text x="${Math.min(X(lt) + 7, W - 90)}" y="${Math.max(Y(lv) - 8, T + 10)}" font-size="11" font-weight="600" fill="var(--ink)">${fmt(lt)}시간 뒤 ${fmt(lv)}mg</text></svg>`;
}

/* ---------- 결과 ---------- */
function bar(label, value, max, color, text) {
  const w = max > 0 ? Math.min(100, (value / max) * 100) : 0;
  return `<div class="hbar"><span>${label}</span><div class="t"><i style="width:${w}%;background:${color}"></i></div><span class="v">${text}</span></div>`;
}

function cardHTML(r) {
  const p = r.params, tone = TONE[r.risk.tone];
  const pct = r.percentOfLimit;
  return `<div class="panel">
    <h3 class="sec">${esc(r.name)}<small>${esc(p.absorptionLabel)} · 값 신뢰도 ${esc(p.confidence)}</small>
      <span class="chip" style="margin-left:6px;color:${tone};border:1px solid ${tone};background:none;font-weight:600">${esc(r.risk.level)}</span></h3>
    ${bar('먹은 양 D', r.intakeMg, r.intakeMg, 'var(--muted)', fmt(r.intakeMg) + 'mg')}
    ${bar('흡수된 양 A', r.absorbedMg, r.intakeMg, 'var(--accent)', fmt(r.absorbedMg) + 'mg')}
    ${bar('흡수 안 된 양', r.notAbsorbedMg, r.intakeMg, 'var(--g3)', fmt(r.notAbsorbedMg) + 'mg')}
    <p class="note" style="margin-top:2px">흡수율 ${fmt(r.absorptionRate)}%${p.absorption === 'carrier' ? ' — 운반체가 포화돼 많이 먹을수록 흡수율이 떨어져요' : ''}</p>
    ${pct != null ? bar('기준 대비', pct, 100, tone, Math.round(pct) + '%') + `<p class="note">${esc(p.limit.label)} · 체중 ${fmt(weight)}kg 기준, 먹은 양 D로 계산</p>` : '<p class="note">비교할 기준값이 없어요.</p>'}
    ${r.remainingMg != null ? `<p style="margin:10px 0 4px"><b>${fmt(later)}시간 뒤 몸에 남은 양 약 ${fmt(r.remainingMg)}mg</b> <span class="note">(반감기 ${fmt(p.halfLifeHours)}시간)</span></p>` : ''}
    ${p.absorption === 'carrier' ? saturationSVG(r) : p.halfLifeHours ? decaySVG(r) : ''}
    <p class="note">${esc(p.effect)}</p>
    <p class="note">근거: ${esc(p.source)}</p></div>`;
}

function render() {
  $('#b-list').innerHTML = intakes.length
    ? `<table class="rank"><tbody>${intakes.map((it) => `<tr><td>${esc(it.name)}<br><span class="note">${esc(ADDITIVES[it.key]?.name || it.key)}${it.detail ? ' · ' + esc(it.detail) : ''}${it.hoursAgo ? ` · ${fmt(it.hoursAgo)}시간 전` : ''}</span></td><td class="n">${fmt(it.mg)}mg</td><td><button type="button" class="btn ghost" data-del="${it.id}" aria-label="${esc(it.name)} 삭제">삭제</button></td></tr>`).join('')}</tbody></table>`
    : '<p class="note">아직 추가한 것이 없어요. 위에서 추가하거나 예시 버튼을 눌러 보세요.</p>';
  const res = analyzeDay(intakes, weight, later);
  $('#b-out').innerHTML = res.length
    ? `<div class="stats" style="margin-top:0">${res.map(cardHTML).join('')}</div><p class="note">${esc(DISCLAIMER)}</p>`
    : '<p class="msg">먹은 식품의 첨가물 양을 추가하면 흡수량, 기준 대비 비율, 몸속 잔류량이 여기에 나와요.</p>';
}

/* ---------- 모델 설명 ---------- */
function modelHTML() {
  const rows = Object.values(ADDITIVES).map((p) => `<tr><td>${esc(p.name)}</td><td>${esc(p.absorptionLabel)}</td><td class="n">${p.Amax ?? '–'}</td><td class="n">${p.K ?? '–'}</td><td class="n">${p.absorption === 'carrier' ? '–' : p.F}</td><td class="n">${p.halfLifeHours ?? '–'}</td><td>${esc(p.limit?.label || '–')}</td><td>${esc(p.confidence)}</td></tr>`).join('');
  return `<summary class="sec" style="cursor:pointer;font-weight:600">계산 모델 설명 (공통식과 값)</summary>
    <p><b>공통식</b> A = A_max × D ÷ (K + D). D는 먹은 양, A는 몸에 흡수된 양이에요. 운반체로 흡수되는 물질은 많이 먹을수록 흡수율이 떨어지고(포화), D가 K보다 훨씬 작은 물질은 식이 A = F × D가 돼서 먹은 양에 비례해 흡수돼요.</p>
    <p><b>값을 정하는 3단계 규칙</b></p>
    <ol><li>단순 확산 물질 → 문헌의 생체이용률 F</li><li>운반체 수송 물질 → 문헌의 두 점(섭취량, 흡수율)을 연립해 A_max, K (비타민C: 200mg 100%, 1,000mg 50% → A_max 800, K 600)</li><li>자료 없음 → F = 1 (보수적 가정)</li></ol>
    <p><b>세 가지 지표</b> 기준 대비 % = 먹은 양 D ÷ 체중 ÷ 기준값 × 100 (ADI는 먹은 양 기준이라 D로 계산) · 흡수 안 된 양 = D − A · h시간 뒤 잔류량 = A × (1/2)^(h ÷ 반감기)</p>
    <div class="lab"><table><thead><tr><th>첨가물</th><th>흡수 방식</th><th>A_max</th><th>K</th><th>F</th><th>반감기(h)</th><th>기준</th><th>신뢰도</th></tr></thead><tbody>${rows}</tbody></table></div>
    <p class="note">${esc(DISCLAIMER)} 기준 대비 50% 미만은 여유, 50~100%는 주의, 100% 초과는 기준 초과로 표시해요. ADI에는 안전계수 100이 들어 있어서 조금 넘었다고 바로 위험한 것은 아니에요.</p>`;
}

/* ---------- 다른 탭과 연결 ---------- */
function keyOfEntry(e) {
  const a = e.a || [];
  if (a.includes('아질산나트륨')) return 'nitrite';
  if (a.includes('카페인')) return 'caffeine';
  if (a.some((x) => x.includes('아스코르브산') || x === '비타민c')) return 'vitaminC';
  return null;
}

function goPrefill(key, name) {
  document.querySelector('nav button[data-tab="body"]').click();
  $('#b-key').value = key; formMode();
  $('#b-name').value = name || '';
  (key === 'nitrite' ? $('#b-grams') : $('#b-mg')).focus();
  $('#tab-body').scrollIntoView({ behavior: 'smooth', block: 'start' });
}

/** 제품·원재료 분석 결과 아래에 붙는 안내. index.html의 analysisHTML이 불러요. */
function hintHTML(name, a) {
  const keys = [...new Set((a.adds || []).map((f) => keyOfEntry(f.e)).filter(Boolean))];
  if (!keys.length) return '';
  return `<section><h3 class="sec">체내 흡수량<small>공통식으로 계산할 수 있는 첨가물이 있어요</small></h3><div class="panel">
    <p style="margin:0 0 8px">${keys.map((k) => `<button type="button" class="btn ghost" data-body-prefill="${k}" data-name="${esc(name)}">${esc(ADDITIVES[k].name)} 흡수량 계산하기</button>`).join(' ')}</p>
    <p class="note">비타민C·카페인은 포장의 표시값(mg)을, 아질산은 먹은 양(g)을 넣으면 「체내 영향」 탭에서 계산해요.</p></div></section>`;
}

document.addEventListener('click', (e) => {
  const b = e.target.closest('[data-body-prefill]'); if (!b) return;
  goPrefill(b.dataset.bodyPrefill, b.dataset.name);
});

window.SunduckBody = { hintHTML, goPrefill };
$('#b-model').innerHTML = modelHTML();
bindForm();
render();
