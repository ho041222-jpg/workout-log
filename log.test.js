import test from 'node:test'
import assert from 'node:assert/strict'
import { migrate, parseValue, stepValue, volume, cardio, setCount, lastSets, topSet, doneExercises, progress, dayText, newExercise, fromRoutine, finish, weekStart, weekReport } from './log.js'

const set = (weight, reps, done = true) => ({ weight, reps, done })
const squat = (...sets) => ({ name: '스쿼트', part: '하체', sets })
const workout = (date, ...exercises) => ({ id: date, date, start: null, exercises })

test('저장된 값이 없으면 빈 상태로 시작한다', () => {
  assert.deepEqual(migrate(null).workouts, [])
})

test('첫 버전 기록을 날짜별 운동으로 옮긴다', () => {
  const old = [
    { id: 'a', date: '2026-01-02', name: '스쿼트', weight: 60, reps: 5, sets: 3 },
    { id: 'b', date: '2026-01-02', name: '내 운동', weight: 0, reps: 8, sets: 1 },
    { id: 'c', date: '2026-01-03', name: '바벨컬', weight: 20, reps: 10, sets: 2 },
  ]
  const { workouts } = migrate(old)
  assert.deepEqual(workouts.map(w => w.date), ['2026-01-02', '2026-01-03'])
  assert.deepEqual(workouts[0].exercises.map(e => [e.part, e.sets.length]), [['하체', 3], ['기타', 1]])
  assert.equal(volume(workouts[0].exercises), 900)
})

test('현재 형식은 그대로 두고 모르는 형식은 거부한다', () => {
  const state = { workouts: [], routines: [], active: null }
  assert.deepEqual(migrate(state), state)
  assert.throws(() => migrate({ foo: 1 }))
})

test('무게와 횟수 입력을 검증한다', () => {
  assert.deepEqual(['', '62.5', '-1', 'x', '10000'].map(v => parseValue('weight', v)), [0, 62.5, null, null, null])
  assert.deepEqual(['10', '', '0', '1.5'].map(v => parseValue('reps', v)), [10, null, null, null])
})

test('완료한 세트만 볼륨과 세트 수에 넣는다', () => {
  const exercises = [squat(set(100, 10), set(100, 10, false))]
  assert.deepEqual([volume(exercises), setCount(exercises)], [1000, 1])
})

test('가장 최근 기록과 최고 세트를 찾는다', () => {
  const history = [workout('2026-01-09', squat(set(80, 5), set(90, 3))), workout('2026-01-02', squat(set(60, 5)))]
  assert.equal(topSet(lastSets(history, squat()), '하체').weight, 90)
  assert.equal(lastSets(history, { name: '벤치프레스', part: '가슴' }), undefined)
})

test('종목과 루틴을 지난 기록의 무게로 채운다', () => {
  const history = [workout('2026-01-02', squat(set(60, 5), set(70, 5)))]
  assert.deepEqual(newExercise('스쿼트', '하체', history).sets, [set(60, 5, false), set(70, 5, false)])
  assert.equal(newExercise('벤치프레스', '가슴', history).sets.length, 3)
  const routine = { exercises: [squat(set(20, 5), set(20, 5), set(20, 5))] }
  assert.deepEqual(fromRoutine(routine, history)[0].sets.map(s => s.weight), [60, 70, 70])
  assert.deepEqual(fromRoutine(routine, [])[0].sets.map(s => s.weight), [20, 20, 20])
})

test('운동을 마치면 미완료 세트를 버리고, 전부 미완료면 null이다', () => {
  const active = { id: 'x', date: '2026-01-02', start: 0, exercises: [squat(set(60, 5), set(60, 5, false)), squat(set(1, 1, false))] }
  assert.deepEqual(finish(active), { id: 'x', date: '2026-01-02', start: 0, exercises: [squat(set(60, 5))] })
  assert.equal(finish({ ...active, exercises: [] }), null)
})

test('월요일부터 일요일까지를 한 주로 집계한다', () => {
  assert.deepEqual(['2026-12-21', '2026-12-27', '2026-12-28'].map(weekStart), ['2026-12-21', '2026-12-21', '2026-12-28'])
  const history = [workout('2026-12-20', squat(set(1, 1))), workout('2026-12-21', squat(set(100, 10))), workout('2026-12-27', squat(set(50, 10)))]
  const report = weekReport(history, '2026-12-21')
  assert.deepEqual(report.days.map(d => d.volume), [1000, 0, 0, 0, 0, 0, 500])
  assert.deepEqual(report.parts, [{ part: '하체', volume: 1500, sets: 2 }])
})

test('빠른 버튼은 최솟값 아래로 내려가지 않고 소수 오차를 남기지 않는다', () => {
  assert.equal(stepValue('weight', 60, -2.5), 57.5)
  assert.equal(stepValue('weight', 5, -10), 0)
  assert.equal(stepValue('reps', 3, -5), 1)
  assert.equal(stepValue('weight', 64.1, -2.5), 61.6)
})

test('유산소는 시간과 거리로 따로 집계하고 볼륨과 세트 수에는 넣지 않는다', () => {
  const run = (...sets) => ({ name: '달리기', part: '유산소', sets })
  const exercises = [squat(set(100, 10)), run({ minutes: 20, km: 3.1, done: true }, { minutes: 10, km: 1.2, done: true }, { minutes: 5, km: 1, done: false })]
  assert.deepEqual([volume(exercises), setCount(exercises), cardio(exercises)], [1000, 1, { minutes: 30, km: 4.3 }])
  const report = weekReport([workout('2026-12-21', ...exercises)], '2026-12-21')
  assert.deepEqual([report.volume, report.cardio.minutes, report.parts.length], [1000, 30, 1])
})

test('유산소 종목은 지난 유산소 기록만 불러온다', () => {
  assert.deepEqual(newExercise('걷기', '유산소', []).sets, [{ minutes: 30, km: 0, done: false }])
  const old = migrate([{ id: 'a', date: '2026-01-02', name: '걷기', weight: 5, reps: 5, sets: 1 }]).workouts
  assert.equal(old[0].exercises[0].part, '기타')
  assert.deepEqual(newExercise('걷기', '유산소', old).sets, [{ minutes: 30, km: 0, done: false }])
  assert.equal(stepValue('km', 0.2, 0.1), 0.3)
  assert.deepEqual([parseValue('minutes', ''), parseValue('km', '')], [null, 0])
})

test('종목별 변화를 오래된 날짜부터 하루에 하나씩 모은다', () => {
  const run = (minutes, km) => ({ name: '달리기', part: '유산소', sets: [{ minutes, km, done: true }] })
  const pushup = reps => ({ name: '푸쉬업', part: '가슴', sets: [set(0, reps)] })
  const history = [
    workout('2026-01-09', squat(set(80, 5), set(90, 3)), run(20, 3), run(10, 1)),
    workout('2026-01-02', squat(set(60, 5)), pushup(12)),
    workout('2026-01-09', squat(set(100, 1))),
  ]
  const { field, days } = progress(history, squat())
  assert.deepEqual([field, days.map(d => [d.date, d.weight])], ['weight', [['2026-01-02', 60], ['2026-01-09', 100]]])
  assert.deepEqual(progress(history, run()), { field: 'minutes', days: [{ date: '2026-01-09', minutes: 30, km: 4 }] })
  assert.equal(progress(history, pushup()).field, 'reps')
  assert.deepEqual(doneExercises(history).map(e => e.name), ['스쿼트', '달리기', '푸쉬업'])
})

test('그날 한 운동을 지난번 기록과 함께 AI에게 보여줄 글로 만든다', () => {
  const run = { name: '달리기', part: '유산소', sets: [{ minutes: 30, km: 4.5, done: true }] }
  const history = [
    workout('2025-12-20', squat(set(80, 5))), workout('2025-12-30', squat(set(90, 5), set(90, 4))),
    workout('2026-01-02', squat(set(100, 5), set(0, 8)), run), workout('2026-01-03', squat(set(50, 5))),
  ]
  assert.equal(dayText(history, '2026-01-02'), `# 2026-01-02 (금) 운동 기록

## 스쿼트 (하체)
- 이날 2세트: 100kg × 5회, 맨몸 × 8회
- 지난번 2025-12-30: 90kg × 5회, 90kg × 4회

## 달리기 (유산소)
- 이날 1세트: 30분 · 4.5km
- 지난번 없음

## 합계
- 근력: 2세트, 볼륨 500kg (무게 × 횟수의 합, 맨몸은 0kg)
- 유산소: 30분 · 4.5km`)
  assert.equal(dayText(history, '2026-01-04'), '')
})
