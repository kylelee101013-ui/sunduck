// 보고서의 손계산 값과 body-model.js 결과가 같은지 확인해요.  실행: node tests/body-model.test.mjs
import assert from 'node:assert/strict';
import { ADDITIVES, absorbedAmount, fitCarrierParams, percentOfLimit, remainingAfter, analyzeDay, mgFromFood } from '../body-model.js';

const near = (a, b, tol) => assert.ok(Math.abs(a - b) <= tol, `${a} ≠ ${b}`);

const fit = fitCarrierParams(200, 1.0, 1000, 0.5);            // 규칙 2: 두 점 연립
near(fit.K, 600, 1e-9); near(fit.Amax, 800, 1e-9);
near(absorbedAmount(500, ADDITIVES.vitaminC), 363.6, 0.1);     // 비타500 1병 ≈ 364mg (73%)
near(absorbedAmount(1000, ADDITIVES.vitaminC), 500, 1e-9);     // 2병 ≈ 500mg (50%)
near(absorbedAmount(100, ADDITIVES.caffeine), 99, 1e-9);
near(absorbedAmount(4, ADDITIVES.nitrite), 4, 1e-9);
near(percentOfLimit(4, 60, ADDITIVES.nitrite.limit), 95.2, 0.1); // 60kg, 아질산 4mg → 약 95%
near(remainingAfter(99, 7, 5), 37.5, 0.1);                       // 카페인 7시간 뒤 ≈ 37.5mg
near(mgFromFood(50, 70), 3.5, 1e-9);                              // 소시지 50g × 70mg/kg

const day = analyzeDay([{ key: 'caffeine', mg: 100, hoursAgo: 2 }, { key: 'caffeine', mg: 50 }], 60, 3);
near(day[0].intakeMg, 150, 1e-9);
near(day[0].percentOfLimit, 100, 1e-9);
near(day[0].remainingMg, 99 * 0.5 ** (5 / 5) + 49.5 * 0.5 ** (3 / 5), 1e-9);
console.log('모든 검증 통과');
