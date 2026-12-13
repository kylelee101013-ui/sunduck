/**
 * body-model.js — 식품첨가물 체내 흡수량 계산 모델 (화면 코드 없이 계산만)
 *
 * 공통식:  A = A_max × D ÷ (K + D)   운반체 수송 (많이 먹을수록 포화)
 *          A = F × D                  단순 확산 (D가 K보다 훨씬 작을 때 공통식이 이 꼴이 됨)
 *   D: 섭취량(mg)  A: 체내 흡수량(mg)
 *
 * 값을 정하는 3단계 규칙
 *   1) 단순 확산 물질 → 문헌의 생체이용률 F
 *   2) 운반체 수송 물질 → 문헌의 두 점(섭취량, 흡수율)을 연립해 A_max, K
 *   3) 자료 없음 → F = 1 (모두 흡수된다고 보는 보수적 가정)
 *
 * 기준 대비 %는 섭취량 D로 계산한다. ADI·상한섭취량은 먹은 양으로 정한 값이라 흡수율이 이미 반영돼 있다.
 * 흡수량 A는 흡수되지 않은 양(D − A)과 시간에 따른 몸속 잔류량을 구할 때 쓴다.
 */

/** 첨가물 값 표. 새 첨가물은 행만 추가하면 된다. */
export const ADDITIVES = {
  vitaminC: {
    name: '비타민C',
    unit: 'mg',
    absorption: 'carrier',
    absorptionLabel: '운반체 수송 (SVCT1)',
    Amax: 800,
    K: 600,
    halfLifeHours: null,
    limit: { perKg: false, value: 2000, label: '상한섭취량 2,000mg/일' },
    effect: '항산화, 콜라겐 합성, 철 흡수를 도와요. 흡수되지 않은 양이 장에 남으면 설사·복통의 원인이 돼요.',
    source: 'Levine 외(1996): 200mg 전부 흡수 · 2020 한국인 영양소 섭취기준: 1g 이상이면 흡수율 50% 이하 → 두 점 연립',
    confidence: '중',
  },
  caffeine: {
    name: '카페인',
    unit: 'mg',
    absorption: 'diffusion',
    absorptionLabel: '단순 확산',
    F: 0.99,
    halfLifeHours: 5,
    limit: { perKg: true, value: 2.5, label: '청소년 최대 권고량 2.5mg/kg/일' },
    effect: '졸음 신호를 보내는 아데노신의 작용을 막아 잠을 깨워요. 많으면 떨림·불안·수면 방해가 생겨요.',
    source: 'NCBI Bookshelf: 45분 안에 99% 흡수, 평균 반감기 약 5시간(1.5~9.5시간) · 식약처 청소년 권고량',
    confidence: '높음',
  },
  nitrite: {
    name: '아질산',
    unit: 'mg',
    absorption: 'diffusion',
    absorptionLabel: '단순 확산',
    F: 1.0,
    halfLifeHours: 0.5,
    limit: { perKg: true, value: 0.07, label: 'ADI 0.07mg/kg/일 (아질산 이온)' },
    defaultConcMgPerKg: 70,
    effect: '헤모글로빈을 산화시켜 산소 운반을 방해할 수 있어요(메트헤모글로빈). 위 속에서 아민과 반응해 니트로사민을 만들 수 있어요.',
    source: 'EFSA(2017): 거의 100% 흡수 · JECFA: 평균 반감기 약 30분, ADI 0~0.07mg/kg',
    confidence: '높음',
  },
  unknown: {
    name: '기타 첨가물 (자료 없음)',
    unit: 'mg',
    absorption: 'unknown',
    absorptionLabel: '자료 없음',
    F: 1.0,
    halfLifeHours: null,
    limit: null,
    effect: '흡수 자료가 없어 모두 흡수된다고 가정해요.',
    source: '규칙 3: 자료가 없으면 F = 1 (보수적 가정)',
    confidence: '낮음',
  },
};

export const DISCLAIMER = '교육용 추정값이며, 실제 흡수량은 개인차가 있습니다.';

/** 규칙 2: 두 점 (D1, f1), (D2, f2)에서 A_max, K를 구한다. f는 흡수율(0~1). */
export function fitCarrierParams(D1, f1, D2, f2) {
  const K = (f2 * D2 - f1 * D1) / (f1 - f2);
  const Amax = f1 * (K + D1);
  if (!(K > 0 && Amax > 0)) throw new Error('두 점으로 A_max, K를 구할 수 없어요. 섭취량이 클수록 흡수율이 작아야 해요.');
  return { Amax, K };
}

/** 공통식: 섭취량 D(mg) → 체내 흡수량 A(mg) */
export function absorbedAmount(D, p) {
  if (!(D > 0)) return 0;
  if (p.absorption === 'carrier') return (p.Amax * D) / (p.K + D);
  return (p.F ?? 1) * D;
}

/** 흡수량 A가 h시간 뒤 몸에 남은 양. 반감기 정보가 없으면 null */
export function remainingAfter(A, h, halfLifeHours) {
  if (!halfLifeHours) return null;
  return A * Math.pow(0.5, Math.max(0, h) / halfLifeHours);
}

/** 기준 대비 % (섭취량 D 기준) */
export function percentOfLimit(D, bodyWeightKg, limit) {
  if (!limit || !(bodyWeightKg > 0)) return null;
  return (D / (limit.perKg ? limit.value * bodyWeightKg : limit.value)) * 100;
}

export function riskLevel(pct) {
  if (pct == null) return { level: '기준 없음', tone: 'none' };
  if (pct < 50) return { level: '여유', tone: 'ok' };
  if (pct <= 100) return { level: '주의', tone: 'warn' };
  return { level: '기준 초과', tone: 'over' };
}

/** 제품에서 먹은 양(g)과 농도(mg/kg)로 첨가물 섭취량(mg) */
export const mgFromFood = (grams, concMgPerKg) => (grams / 1000) * concMgPerKg;

/**
 * 하루 섭취 분석
 * @param intakes [{key, mg, hoursAgo}]  key: ADDITIVES의 키
 * @param bodyWeightKg 체중
 * @param laterHours 지금부터 몇 시간 뒤의 잔류량을 볼지
 */
export function analyzeDay(intakes, bodyWeightKg, laterHours = 0) {
  const out = {};
  for (const it of intakes) {
    const p = ADDITIVES[it.key] || ADDITIVES.unknown;
    const A = absorbedAmount(it.mg, p);
    const r = (out[it.key] ??= { key: it.key, p, D: 0, A: 0, left: p.halfLifeHours ? 0 : null, doses: [] });
    r.D += it.mg;
    r.A += A;
    r.doses.push({ D: it.mg, A, hoursAgo: it.hoursAgo || 0 });
    if (r.left !== null) r.left += remainingAfter(A, (it.hoursAgo || 0) + laterHours, p.halfLifeHours);
  }
  return Object.values(out).map((r) => {
    const pct = percentOfLimit(r.D, bodyWeightKg, r.p.limit);
    return {
      key: r.key, name: r.p.name, params: r.p,
      intakeMg: r.D, absorbedMg: r.A, notAbsorbedMg: r.D - r.A,
      absorptionRate: r.D > 0 ? (r.A / r.D) * 100 : null,
      percentOfLimit: pct, risk: riskLevel(pct), remainingMg: r.left, doses: r.doses,
    };
  });
}
